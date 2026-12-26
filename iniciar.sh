#!/usr/bin/env bash
# Liga o PortaAporta (backend + site) para demonstração local. Ctrl+C encerra.
# Para exigir login (USUARIOS do .env): LOGIN=1 bash iniciar.sh
RAIZ="$(cd "$(dirname "$0")" && pwd)"
[ -n "$LOGIN" ] || export USUARIOS=""
command -v npm >/dev/null || { echo "Instale o Node.js antes."; exit 1; }
for p in 8000 5173; do fuser -k "$p/tcp" >/dev/null 2>&1; done
sleep 1

cd "$RAIZ/backend" || exit 1
[ -x venv/bin/python ] || python3 -m venv venv || exit 1
venv/bin/python -m pip install -q -r requirements.txt || { echo "Falha ao instalar o backend."; exit 1; }
[ -f .env ] || cp .env.example .env
venv/bin/python -m uvicorn main:app --port 8000 &
API=$!
trap 'kill $API 2>/dev/null' EXIT

echo "Aguardando o backend..."
for i in $(seq 1 90); do
  kill -0 $API 2>/dev/null || { echo "O backend parou. O erro está logo acima."; exit 1; }
  curl -sf -o /dev/null http://127.0.0.1:8000/docs && break
  [ "$i" = 90 ] && { echo "O backend não respondeu em 90 s."; exit 1; }
  sleep 1
done

cd "$RAIZ/frontend" || exit 1
[ -d node_modules ] || npm install || exit 1
echo "Pronto: abra http://localhost:5173"
npm run dev -- --port 5173 --strictPort
