FROM python:3.12-slim

WORKDIR /app

# RUN apt-get update && apt-get install -y \
#     # gcc \
#     libpq-dev \
#     build-essential \
#     && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY ./src ./src

ENV PYTHONPATH=/app/src

EXPOSE 8001
CMD ["sh", "-c", "alembic -c /app/src/microservices/trackfit/alembic.ini upgrade head && uvicorn microservices.trackfit.main:app --host 0.0.0.0 --port 8001"]