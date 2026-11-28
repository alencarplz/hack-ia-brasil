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
| `GET/POST /whatsapp/webhook` | Canal WhatsApp (verificação e mensagens da Cloud API da Meta) |

- `ia.py`: Gemini (transcrição do áudio + ficha em JSON), com `anonimizar()` antes do envio. Sem `GEMINI_API_KEY`, ou com `IA_MOCK=1`, usa a estruturação simulada.
- `sinais.py` / `comparacao.py`: regras determinísticas de alerta e comparação antes × agora.
- `python test_gemini.py`: valida o Gemini em 5 casos. `pytest tests`: testes offline.
- Privacidade: ver `LGPD.md`.

## Canal WhatsApp (demo grátis com o número de teste da Meta)

O ACS manda um áudio ou texto para o número de teste. O bot busca o nome na microárea do ACS e, quando a idade é informada, procura uma correspondência exata. Se só encontrar homônimos com um ano de diferença, pede que o ACS escolha um cadastro ou confirme **Cadastrar novo paciente**. Se não houver correspondência nem homônimo próximo e a idade for dita, o bot cadastra um novo paciente. Quando a identificação fica em dúvida, o ACS escolhe numa lista (código + grupo + idade, sem nome) ou digita o código. A resposta confirma o registro e a visita aparece na fila da UBS. Números fora de `WHATSAPP_ACS` são ignorados, e cada ACS só vê os pacientes da própria microárea. Envie `cancelar` para descartar um relato.

1. Em developers.facebook.com, crie um app (tipo Empresa) com o caso de uso WhatsApp. Em **Etapa 1. Experimente**: gere o token (`WHATSAPP_TOKEN`), copie o ID do número de telefone (`WHATSAPP_PHONE_NUMBER_ID`) e cadastre em **Para** os celulares dos ACS. Em **Configurações do app > Básico**, copie a chave secreta (`WHATSAPP_APP_SECRET`).
2. No `.env`: essas três variáveis, um `WHATSAPP_VERIFY_TOKEN` qualquer e `WHATSAPP_ACS="5583999998888|Cruz das Armas|Carlos ACS"` (microárea igual à do cadastro; vários separados por `;`).
3. Suba o backend e abra um túnel HTTPS grátis: `cloudflared tunnel --url http://127.0.0.1:8000` (a URL muda a cada execução). Sem `USUARIOS`, quem chega pelo túnel só alcança `/whatsapp/webhook`; o painel continua em localhost.
4. No app da Meta, em **WhatsApp > Configuração > Webhook**: URL `https://<túnel>/whatsapp/webhook`, token de verificação = `WHATSAPP_VERIFY_TOKEN`, e assine o campo **messages**.

O token temporário dura 24 h; troque no `.env` e reinicie o backend.
