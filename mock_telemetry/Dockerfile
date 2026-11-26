FROM python:3.12-slim

WORKDIR /app
COPY pyproject.toml ./
RUN pip install --no-cache-dir fastapi==0.115.6 uvicorn[standard]==0.34.0 pydantic==2.10.4

COPY mock_telemetry ./mock_telemetry
CMD ["uvicorn", "mock_telemetry.main:app", "--host", "0.0.0.0", "--port", "8001"]
