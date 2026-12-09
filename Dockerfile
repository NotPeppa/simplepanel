# Stage 1: Build frontend static bundle
FROM node:20-alpine AS web-builder

WORKDIR /web

COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci

COPY frontend/ ./
RUN npm run build


# Stage 2: All-in-One FastAPI + Static SPA runtime
FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_HOST=0.0.0.0 \
    APP_PORT=8000 \
    STATIC_DIR=/app/static \
    DATABASE_URL=sqlite:////app/data/simplepanel.db

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && mkdir -p /app/data

COPY backend/app ./app
COPY backend/env.example ./env.example
COPY --from=web-builder /web/dist ./static

VOLUME ["/app/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz', timeout=3)" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
