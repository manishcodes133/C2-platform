FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
    gcc \
    libpq-dev \
    postgresql-client \
    libkrb5-dev \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

RUN pip install --no-cache-dir --upgrade pip==26.2.1 && pip install --no-cache-dir -r requirements.txt && pip check

COPY ./app ./app
# Provider signing tools are intentionally excluded from the customer image.

# Alembic
COPY ./alembic.ini ./alembic.ini
COPY ./alembic ./alembic

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN useradd --uid 10001 --create-home c2runtime && mkdir -p /app/logs /app/auth-config /app/recordings && chown 10001:10001 /app/logs /app/auth-config /app/recordings && chmod 700 /app/auth-config /app/recordings
USER 10001
ENV C2_DATABASE_CONFIG_DIR=/app/auth-config/database

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
