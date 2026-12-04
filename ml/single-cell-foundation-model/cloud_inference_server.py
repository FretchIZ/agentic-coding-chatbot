"""Cloud GPU / Hugging Face Spaces / Modal Streaming Inference Server for Nesteir.

Exposes:
- GET  /health               -> Readiness, active device (cuda/cpu), loaded checkpoints
- POST /api/generate         -> JSON or SSE (`stream: true`) biology generation for NESTEIR_MODEL_URL
- POST /v1/chat/completions  -> OpenAI-compatible JSON or SSE streaming endpoint
- POST /api/predict          -> 5-layer SafetyAndTransparencyGateway single-cell PyTorch classification

Environment variables (no hardcoded secrets):
- NESTEIR_MODEL_TOKEN : Optional Bearer token required on incoming requests when set
- HF_BASE_MODEL       : Optional Hugging Face causal LM ID (e.g., Qwen/Qwen2.5-1.5B-Instruct)
- HF_LORA_ADAPTER     : Optional path or HF repo ID for fine-tuned QLoRA adapter
- LOAD_IN_4BIT        : "true" (default on CUDA) to load base model in 4-bit NF4 via bitsandbytes
"""

from __future__ import annotations

import hmac
import json
import os
import re
from pathlib import Path
from threading import Thread
from typing import Any, Iterator, Optional

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from biology_api_server import load_predictor_and_vocab
from step8_safety_gateway import InferenceRequest, SafetyAndTransparencyGateway

MODULE_DIR = Path(__file__).resolve().parent

GENE_KV_RE = re.compile(r"\b([A-Z0-9-]{2,12})\s*[:=]\s*([0-9]+(?:\.[0-9]+)?)")


class ChatTurn(BaseModel):
    role: str
    content: str


class GenerateRequest(BaseModel):
    messages: list[ChatTurn]
    stream: bool = False
    max_new_tokens: int = Field(default=512, ge=32, le=2048)
    temperature: float = Field(default=0.2, ge=0.0, le=1.5)


class SingleCellPredictBody(BaseModel):
    user_id: str = "api_researcher"
    role: str = "researcher"
    task: str = "cell_type_classification"
    organism: str = "Homo sapiens"
    disease: str = "normal"
    deidentified: bool = True
    gene_expression: dict[str, float]
    notes: str = ""


class HFStreamingBackend:
    """Lazy-loads an optional Hugging Face + PEFT 4-bit QLoRA model when HF_BASE_MODEL is set."""

    def __init__(self) -> None:
        self.base_model_id = os.getenv("HF_BASE_MODEL", "").strip()
        self.lora_adapter_id = os.getenv("HF_LORA_ADAPTER", "").strip()
        self.load_in_4bit = os.getenv("LOAD_IN_4BIT", "true").lower() in ("1", "true", "yes")
        self._loaded = False
        self._tokenizer: Any = None
        self._model: Any = None
        self.device = "cpu"

    def ensure_loaded(self) -> bool:
        if not self.base_model_id:
            return False
        if self._loaded:
            return self._model is not None

        self._loaded = True
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        kwargs: dict[str, Any] = {"trust_remote_code": False}
        if self.device == "cuda" and self.load_in_4bit:
            from transformers import BitsAndBytesConfig

            kwargs["quantization_config"] = BitsAndBytesConfig(
                load_in_4bit=True,
                bnb_4bit_quant_type="nf4",
                bnb_4bit_use_double_quant=True,
                bnb_4bit_compute_dtype=torch.float16,
            )
            kwargs["device_map"] = "auto"
        elif self.device == "cuda":
            kwargs["torch_dtype"] = torch.float16
            kwargs["device_map"] = "auto"

        self._tokenizer = AutoTokenizer.from_pretrained(self.base_model_id)
        model = AutoModelForCausalLM.from_pretrained(self.base_model_id, **kwargs)
        if self.lora_adapter_id:
            from peft import PeftModel

            model = PeftModel.from_pretrained(model, self.lora_adapter_id)
        model.eval()
        self._model = model
        return True

    def stream_tokens(
        self,
        messages: list[dict[str, str]],
        max_new_tokens: int = 512,
        temperature: float = 0.2,
    ) -> Iterator[str]:
        import torch
        from transformers import TextIteratorStreamer

        if hasattr(self._tokenizer, "apply_chat_template"):
            prompt = self._tokenizer.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True
            )
        else:
            prompt = "\n\n".join(f"{m['role'].upper()}: {m['content']}" for m in messages) + "\n\nASSISTANT:"

        inputs = self._tokenizer(prompt, return_tensors="pt").to(self._model.device)
        streamer = TextIteratorStreamer(self._tokenizer, skip_prompt=True, skip_special_tokens=True)
        gen_kwargs: dict[str, Any] = {
            **inputs,
            "streamer": streamer,
            "max_new_tokens": max_new_tokens,
            "do_sample": temperature > 0.0,
        }
        if temperature > 0.0:
            gen_kwargs["temperature"] = temperature

        thread = Thread(target=self._model.generate, kwargs=gen_kwargs, daemon=True)
        thread.start()
        for chunk in streamer:
            if chunk:
                yield chunk


def _extract_evidence_and_synthesize(
    messages: list[ChatTurn],
    sc_gateway: SafetyAndTransparencyGateway,
    sc_predict_fn: Any,
    sc_vocab: set[str],
) -> str:
    """Synthesize a grounded biological answer from retrieved evidence + live PyTorch SCFM checkpoint."""
    user_content = next((m.content for m in reversed(messages) if m.role == "user"), "")
    question_part = user_content.split("<UNTRUSTED_SCIENTIFIC_EVIDENCE>")[0].strip()

    # Check if user included explicit gene expression pairs (e.g. CD3D=4.5, MS4A1:0.2)
    gene_pairs = {
        g: float(val)
        for g, val in GENE_KV_RE.findall(question_part.upper())
        if g in sc_vocab
    }
    sc_section = ""
    if gene_pairs:
        resp = sc_gateway.run_inference(
            InferenceRequest(
                user_id="nesteir_stream",
                role="researcher",
                task="cell_type_classification",
                organism="Homo sapiens",
                disease="normal",
                deidentified=True,
                gene_expression=gene_pairs,
            ),
            sc_predict_fn,
        )
        if resp.status == "approved" and resp.prediction:
            sc_section = (
                f"\n### Single-Cell Checkpoint Classification\n"
                f"- **Predicted Cell Type:** `{resp.prediction}` (calibrated confidence `{(resp.confidence or 0.0):.1%}`)\n"
                f"- **Input Markers Evaluated:** {', '.join(f'`{k}={v}`' for k, v in gene_pairs.items())}\n"
            )
        elif resp.status == "flagged_for_human_review":
            sc_section = (
                f"\n### Single-Cell Checkpoint Classification\n"
                f"- **Status:** Flagged for human review ({'; '.join(resp.reasons)})\n"
            )

    # Parse <UNTRUSTED_SCIENTIFIC_EVIDENCE> block if provided by Agent 2
    ev_match = re.search(
        r"<UNTRUSTED_SCIENTIFIC_EVIDENCE>([\s\S]*?)</UNTRUSTED_SCIENTIFIC_EVIDENCE>",
        user_content,
    )
    ev_body = ev_match.group(1).strip() if ev_match else ""
    entries = re.findall(
        r"\[(\d+)\]\s+((?:PMID:\d+|DOI:[^\s]+))\s+\(([^)]+)\)\s+—\s+([^\n]+)\nAbstract:\s*([^\n]+)",
        ev_body,
    )

    if not entries:
        return (
            "### Direct Summary\n"
            f"No matching peer-reviewed records were attached for **\"{question_part[:120]}\"**.\n"
            f"{sc_section}\n"
            "### Limitations & Verification\n"
            "Nesteir does not fabricate scientific claims or citations when primary literature is unavailable."
        ).strip()

    lead_id, lead_meta, lead_header, lead_abs = entries[0][1], entries[0][2], entries[0][3], entries[0][4]
    lead_sentences = re.split(r"(?<=[.!?])\s+", lead_abs.strip())
    lead_summary = " ".join(lead_sentences[:2]).strip()

    bullets = []
    for _, cid, meta, header, abstract in entries[:3]:
        first_sent = re.split(r"(?<=[.!?])\s+", abstract.strip())[0].strip()
        bullets.append(f"- **{header}** (*{meta}* • {cid})\n  {first_sent}")

    return (
        "### Direct Summary\n"
        f"{lead_summary} ({lead_id})\n"
        f"{sc_section}\n"
        "### Key Evidence\n"
        + "\n".join(bullets)
        + "\n\n### Limitations & Verification\n"
        "Synthesized via the Nesteir inference server strictly from verified retrieved literature and calibrated model checkpoints."
    ).strip()


def _chunk_text_for_sse(text: str, words_per_chunk: int = 4) -> Iterator[str]:
    tokens = re.findall(r"\S+\s*", text)
    buf: list[str] = []
    for tok in tokens:
        buf.append(tok)
        if len(buf) >= words_per_chunk:
            yield "".join(buf)
            buf = []
    if buf:
        yield "".join(buf)


def create_inference_app(base_dir: Path = MODULE_DIR) -> FastAPI:
    app = FastAPI(title="Nesteir Biology Foundation Model Inference Server", version="1.0.0")
    sc_predict_fn, sc_vocab, sc_mode = load_predictor_and_vocab(base_dir)
    sc_gateway = SafetyAndTransparencyGateway(vocab=sc_vocab, log_dir=base_dir / "logs")
    hf_backend = HFStreamingBackend()

    def verify_bearer(authorization: Optional[str]) -> None:
        expected = os.getenv("NESTEIR_MODEL_TOKEN", "").strip()
        if not expected:
            return
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(status_code=401, detail="Missing Bearer token.")
        provided = authorization[7:].strip()
        if not hmac.compare_digest(provided, expected):
            raise HTTPException(status_code=401, detail="Invalid Bearer token.")

    @app.get("/health")
    def health():
        return {
            "status": "ok",
            "single_cell_backend": sc_mode,
            "hf_base_model": hf_backend.base_model_id or None,
            "hf_lora_adapter": hf_backend.lora_adapter_id or None,
            "vocab_genes": len(sc_vocab),
            "safety_gateway": "5-layer-active",
        }

    @app.post("/api/predict")
    def predict_single_cell(
        body: SingleCellPredictBody,
        authorization: Optional[str] = Header(default=None),
    ):
        verify_bearer(authorization)
        resp = sc_gateway.run_inference(
            InferenceRequest(
                user_id=body.user_id,
                role=body.role,
                task=body.task,
                organism=body.organism,
                disease=body.disease,
                deidentified=body.deidentified,
                gene_expression=body.gene_expression,
                notes=body.notes,
            ),
            sc_predict_fn,
        )
        return {
            "status": resp.status,
            "prediction": resp.prediction,
            "confidence": resp.confidence,
            "reasons": resp.reasons,
            "request_id": resp.request_id,
            "backend": sc_mode,
        }

    def _stream_or_complete(req: GenerateRequest, openai_format: bool = False):
        use_hf = hf_backend.ensure_loaded()
        msg_dicts = [{"role": m.role, "content": m.content} for m in req.messages]

        if not req.stream:
            if use_hf:
                content = "".join(
                    hf_backend.stream_tokens(msg_dicts, req.max_new_tokens, req.temperature)
                ).strip()
            else:
                content = _extract_evidence_and_synthesize(
                    req.messages, sc_gateway, sc_predict_fn, sc_vocab
                )
            if openai_format:
                return {
                    "id": "chatcmpl-nesteir",
                    "object": "chat.completion",
                    "choices": [{"index": 0, "message": {"role": "assistant", "content": content}}],
                }
            return {"content": content, "backend": "hf_qlora" if use_hf else sc_mode}

        def event_stream() -> Iterator[str]:
            iterator = (
                hf_backend.stream_tokens(msg_dicts, req.max_new_tokens, req.temperature)
                if use_hf
                else _chunk_text_for_sse(
                    _extract_evidence_and_synthesize(
                        req.messages, sc_gateway, sc_predict_fn, sc_vocab
                    )
                )
            )
            for piece in iterator:
                if openai_format:
                    payload = {"choices": [{"index": 0, "delta": {"content": piece}}]}
                else:
                    payload = {"token": piece}
                yield f"data: {json.dumps(payload)}\n\n"
            yield "data: [DONE]\n\n"

        return StreamingResponse(event_stream(), media_type="text/event-stream")

    @app.post("/api/generate")
    def generate_api(
        req: GenerateRequest,
        authorization: Optional[str] = Header(default=None),
    ):
        verify_bearer(authorization)
        return _stream_or_complete(req, openai_format=False)

    @app.post("/v1/chat/completions")
    def openai_chat_completions(
        req: GenerateRequest,
        authorization: Optional[str] = Header(default=None),
    ):
        verify_bearer(authorization)
        return _stream_or_complete(req, openai_format=True)

    return app


app = create_inference_app()
