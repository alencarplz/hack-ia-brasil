# Backend: Copiloto de Visita Domiciliar ACS

FastAPI + Pydantic v2. Os dados fictícios ficam em `data/db.json`.

```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # preencher GEMINI_API_KEY (sem chave = modo simulado)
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

- `ia.py`: Gemini (transcrição do áudio + ficha em JSON), com `anonimizar()` antes do envio. Sem `GEMINI_API_KEY`, ou com `IA_MOCK=1`, usa a estruturação simulada.
- `sinais.py` / `comparacao.py`: regras determinísticas de alerta e comparação antes × agora.
- `python test_gemini.py`: valida o Gemini em 5 casos. `pytest tests`: testes offline.
- Privacidade: ver `LGPD.md`.
