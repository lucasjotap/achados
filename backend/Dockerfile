FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*

COPY requirements.txt pyproject.toml ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
RUN pip install --no-cache-dir -e .

EXPOSE 8000

ENV PYTHONPATH=/app
ENV DATABASE_URL=sqlite:////app/data/deals.db

CMD ["python", "-m", "deals", "serve", "--host", "0.0.0.0", "--port", "8000"]
