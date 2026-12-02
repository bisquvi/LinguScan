FROM python:3.11-slim-bookworm

WORKDIR /app

# Install system dependencies for OpenCV, EasyOCR, and PaddleOCR
RUN apt-get -o Acquire::ForceIPv4=true update && apt-get -o Acquire::ForceIPv4=true install -y --no-install-recommends \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender-dev \
    libgl1 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Copy and install Python dependencies
COPY requirements.txt .
RUN pip install --upgrade pip && pip install --default-timeout=1000 --no-cache-dir -r requirements.txt

# Create non-root user and prepare writable OCR model cache directories
RUN adduser --disabled-password --gecos "" appuser \
    && mkdir -p /home/appuser/.EasyOCR /home/appuser/.paddleocr \
    && chown -R appuser:appuser /home/appuser /app

# Copy backend source
COPY --chown=appuser:appuser . .

USER appuser

EXPOSE 8000

# Production default (override with --reload in docker-compose for local dev)
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
