#!/usr/bin/env bash
# Liga o backend (porta 8000) e o frontend juntos. Ctrl+C encerra os dois.
cd "$(dirname "$0")/backend" || exit 1
[ -x venv/bin/python ] || "$(command -v python3.12 || command -v python3)" -m venv venv || exit 1
venv/bin/python -m pip install -q -r requirements.txt || exit 1
[ -f .env ] || cp .env.example .env
venv/bin/python -m uvicorn main:app --reload --port 8000 &
API=$!
trap 'kill $API 2>/dev/null' EXIT
cd ../frontend && { [ -d node_modules ] || npm install; } && npm run dev
