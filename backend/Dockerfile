# Stage 1: Build frontend
FROM node:24-alpine AS frontend
WORKDIR /app
RUN apk upgrade --no-cache
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install
COPY frontend/ .
RUN npm run build

# Stage 2: Python API + static files
FROM python:3.13-alpine
WORKDIR /app
RUN apk upgrade --no-cache
COPY backend/requirements.txt .
# Upgrade pip tooling, install app deps, patch msgpack, then remove build-only
# tooling. Pip's vendored SBOM (bom.cdx.json) and vendored msgpack 1.1.2 otherwise
# show as HIGH findings even though setuptools is uninstalled and app msgpack is patched.
RUN pip install --no-cache-dir --upgrade pip setuptools \
    && pip install --no-cache-dir -r requirements.txt \
    && pip install --no-cache-dir --upgrade "msgpack>=1.2.1" \
    && pip uninstall -y setuptools pip \
    && rm -rf /root/.cache/pip
COPY backend/ .
COPY --from=frontend /app/dist /app/static
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
