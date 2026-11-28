# PortaAporta — Copiloto de Visita Domiciliar

O PortaAporta ajuda Agentes Comunitários de Saúde (ACS) a registrar visitas domiciliares e equipes de Unidades Básicas de Saúde (UBS) a decidir quais casos revisar primeiro. Em vez de organizar relatos soltos à mão, o ACS envia texto ou áudio e o sistema monta uma ficha, destaca sinais de atenção e compara com a visita anterior. A prioridade é uma sugestão: **a decisão é da equipe de saúde, não do sistema**.

## O que você encontra no app

- **Painel UBS:** fila de triagem, ficha de cada visita e revisão pela equipe.
- **Território e mapa de calor:** sinais por bairro, busca ativa e comparação das visitas mais recentes com indicadores oficiais do Observatório da Saúde Pública.
- **WhatsApp do ACS:** relatos enviados ao número configurado viram visitas na mesma fila do app. As fichas identificam o canal de origem, e as visitas entram nos indicadores do território pelos mesmos critérios das visitas feitas no app.

O frontend está em `frontend/` (React e Vite); a API e os dados de demonstração ficam em `backend/` (FastAPI).

## Como rodar

Instale **Python 3.12** e **Node.js 24 com npm**. No Linux ou macOS, use o terminal. No Windows, use o **WSL com Ubuntu**, pois o backend usa `fcntl`, indisponível no Python nativo do Windows. Para instalar o WSL, rode `wsl --install -d Ubuntu` no PowerShell como administrador; depois instale Python e Node.js no Ubuntu e rode os comandos lá.

Abra dois terminais na pasta do repositório:

**Terminal 1 — API**

```bash
cd backend
python3.12 -m venv venv
source venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn main:app --reload --port 8000
```

**Terminal 2 — frontend**

```bash
cd frontend
npm ci
npm run dev
```

Abra [localhost:5173](http://localhost:5173). Em **Registrar visita**, escolha um paciente fictício e envie um relato de teste por texto. Veja a ficha no **Painel UBS**. A [documentação da API](http://localhost:8000/docs) fica na porta 8000.

### Configuração opcional

A demonstração funciona sem login, chave do Gemini ou conta na Meta. Use apenas dados fictícios.

- **Gemini:** use [`backend/.env.example`](backend/.env.example) como modelo para `backend/.env` e preencha `GEMINI_API_KEY`. Sem chave, a ficha usa regras locais.
- **WhatsApp real:** configure a Cloud API da Meta, os números autorizados e o webhook seguindo o [guia do backend](backend/README.md#canal-whatsapp-demo-grátis-com-o-número-de-teste-da-meta).

Se já tiver uma instalação, preserve seu `backend/.env` e o banco local ao atualizar o código e reinstalar as dependências.

## Testes

Com o ambiente virtual ativo, rode `python -m pytest -q tests` em `backend/`. Para verificar a compilação do frontend, rode `npm run build` em `frontend/`.
