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

O ACS manda um áudio ou texto para o número de teste. Se o relato cita o paciente ("seu Zé", "dona Lúcia", "visitei hoje Enzo Cordeiro", "o paciente Lucas"), a visita vai para o paciente com esse nome na microárea do ACS (mesmo nome com idade diferente é outra pessoa); se não houver e a idade for dita, um paciente novo é cadastrado com nome, idade, grupo e condições do relato (grupo padrão: geral). Sem nome, ou com mais de um paciente com o mesmo nome, o ACS escolhe numa lista (código + grupo + idade, sem nome) ou digita o código. A resposta traz só o código do paciente e "Visita registrada (#id)". A visita passa pelo mesmo fluxo do app (`registro.registrar_visita`) com `canal="whatsapp"` e aparece na fila da UBS. Números fora de `WHATSAPP_ACS` são ignorados, e cada ACS só vê os pacientes da própria microárea. Envie `cancelar` para descartar um relato.

1. Em developers.facebook.com, crie um app (tipo Empresa) com o caso de uso WhatsApp. Em **Etapa 1. Experimente**: gere o token (`WHATSAPP_TOKEN`), copie o ID do número de telefone (`WHATSAPP_PHONE_NUMBER_ID`) e cadastre em **Para** os celulares dos ACS. Em **Configurações do app > Básico**, copie a chave secreta (`WHATSAPP_APP_SECRET`).
2. No `.env`: essas três variáveis, um `WHATSAPP_VERIFY_TOKEN` qualquer e `WHATSAPP_ACS="5583999998888|Cruz das Armas|Carlos ACS"` (microárea igual à do cadastro; vários separados por `;`).
3. Suba o backend e abra um túnel HTTPS grátis: `cloudflared tunnel --url http://127.0.0.1:8000` (a URL muda a cada execução). Sem `USUARIOS`, quem chega pelo túnel só alcança `/whatsapp/webhook`; o painel continua em localhost.
4. No app da Meta, em **WhatsApp > Configuração > Webhook**: URL `https://<túnel>/whatsapp/webhook`, token de verificação = `WHATSAPP_VERIFY_TOKEN`, e assine o campo **messages**.

O token temporário dura 24 h; troque no `.env` e reinicie o backend.
