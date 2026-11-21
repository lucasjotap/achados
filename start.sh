#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

echo "=================================================="
echo "          🚀 INICIANDO APP DEALS                  "
echo "=================================================="

# Verifica virtualenv
if [ ! -d ".venv" ]; then
  echo "Criando virtualenv Python..."
  python3 -m venv .venv
  .venv/bin/pip install --upgrade pip wheel setuptools
  .venv/bin/pip install -r backend/requirements.txt
fi

# Verifica node_modules
if [ ! -d "whatsapp-service/node_modules" ]; then
  echo "Instalando dependências do WhatsApp Service (Node.js)..."
  npm install --prefix whatsapp-service
fi

mkdir -p data

echo "Iniciando Serviço WhatsApp (Node.js Baileys na porta 3001)..."
node whatsapp-service/index.js &
WA_PID=$!

cleanup() {
  echo ""
  echo "Encerrando serviços..."
  kill $WA_PID 2>/dev/null || true
  exit 0
}
trap cleanup SIGINT SIGTERM EXIT

sleep 2

echo "Iniciando Painel & API Deals (FastAPI na porta 8000)..."
echo "Painel Web:   http://localhost:8000"
echo "WhatsApp UI:  http://localhost:8000/whatsapp"
echo "Documentação: http://localhost:8000/docs"
echo "=================================================="

export PYTHONPATH="$DIR/backend"
.venv/bin/python -m deals serve --host 0.0.0.0 --port 8000
