"""One-command Serverless NVIDIA T4 GPU deployment on Modal for Nesteir.

Usage:
  1. pip install modal && modal setup
  2. (Optional) modal secret create nesteir-auth NESTEIR_MODEL_TOKEN=<your-random-token>
  3. modal deploy ml/single-cell-foundation-model/modal_deploy.py
  4. Copy the printed https://...modal.run URL into Vercel -> NESTEIR_MODEL_URL
"""

from pathlib import Path
import modal

HERE = Path(__file__).resolve().parent

image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install(
        "fastapi>=0.115.0",
        "uvicorn>=0.30.0",
        "pydantic>=2.7.0",
        "torch>=2.3.0",
        "numpy>=1.26.0",
        "scipy>=1.13.0",
        "scikit-learn>=1.5.0",
        "transformers>=4.44.0",
        "peft>=0.12.0",
        "accelerate>=0.33.0",
        "bitsandbytes>=0.43.0",
    )
    .add_local_dir(str(HERE), remote_path="/app")
)

app = modal.App("nesteir-biology-model", image=image)


@app.asgi_app()
@modal.concurrent(max_inputs=16)
def serve():
    import sys

    sys.path.insert(0, "/app")
    from cloud_inference_server import create_inference_app

    return create_inference_app(Path("/app"))
