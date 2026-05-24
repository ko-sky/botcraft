# EPIC-08 Stream G — optional local AI controller (CPU-only, no GPU)
FROM python:3.11-slim-bookworm

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    MODUBOT_CONTROLLER_HOST=0.0.0.0 \
    MODUBOT_CONTROLLER_PORT=8081 \
    MODUBOT_POLICY_STATE_DIR=/data/policy

COPY pyproject.toml README.md ./
COPY src ./src

RUN pip install --upgrade pip && \
    pip install torch --index-url https://download.pytorch.org/whl/cpu && \
    pip install .

EXPOSE 8081

HEALTHCHECK --interval=10s --timeout=5s --retries=10 --start-period=45s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8081/health')"

CMD ["modubot-controller"]
