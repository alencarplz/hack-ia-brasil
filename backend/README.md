# Backend: Copiloto de Visita Domiciliar ACS

FastAPI + Pydantic v2. Os dados fictícios ficam em `data/db.json`.

```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # preencher GEMINI_API_KEY (Pessoa 2)
uvicorn main:app --reload --port 8000
```

Docs interativas: http://localhost:8000/docs

| Rota | Descrição |
|---|---|
| `GET /pacientes` | Pacientes fictícios |
| `GET /pacientes/{id}/visitas` | Histórico (mais recente primeiro) |
| `GET /fila-ubs?prioridade=&status=` | Última visita de cada paciente, ordenada por prioridade e data |
| `POST /visitas` | multipart: `paciente_id`, `relato_texto` e/ou `audio` |
| `GET /visitas/{id}` | Ficha do caso |
| `PATCH /visitas/{id}/validacao` | Validação profissional (`ValidacaoInput`) |

`ia.py`, `sinais.py` e `comparacao.py` são stubs com assinatura fixa. As Pessoas 2 e 3 substituem esses arquivos.
