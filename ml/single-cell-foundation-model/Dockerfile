# Hugging Face Spaces (Docker SDK, port 7860) / Cloud Run / GPU Container
FROM python:3.12-slim

WORKDIR /app

RUN pip install --no-cache-dir \
    fastapi>=0.115.0 \
    uvicorn>=0.30.0 \
    pydantic>=2.7.0 \
    numpy>=1.26.0 \
    scipy>=1.13.0 \
    scikit-learn>=1.5.0 \
    --extra-index-url https://download.pytorch.org/whl/cpu \
    torch>=2.3.0

COPY . /app

# Train & verify default calibrated single-cell checkpoint if none is bundled
RUN python3 train_and_verify_finetuned.py

EXPOSE 7860

CMD ["uvicorn", "cloud_inference_server:app", "--host", "0.0.0.0", "--port", "7860"]
