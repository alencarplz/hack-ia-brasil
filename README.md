# hack-ia-brasil — Copiloto de Visita Domiciliar

O Agente Comunitário de Saúde (ACS) registra a visita por texto ou áudio. A API transforma o relato em ficha, sinaliza pontos de atenção e compara os dados com a visita anterior. A equipe da Unidade Básica de Saúde (UBS) revisa os casos na fila e valida a prioridade. **A sugestão automática não é diagnóstico.**

## Estrutura

- `frontend/`: app React, TypeScript e Vite com registro de visitas, painel da UBS, fichas e visão do território.
- `backend/`: API FastAPI, integração com Gemini e WhatsApp, regras de alerta e armazenamento local em JSON.
- `backend/data/db.json`: dados fictícios usados na primeira execução. As alterações vão para `backend/data/db.local.json` por padrão.

## Como rodar

Tenha **Python 3.12** e **Node.js 24 com npm**. Execute os comandos abaixo a partir da raiz do repositório.

**Windows:** use o WSL (Ubuntu). O armazenamento usa `fcntl`, que não existe no Python nativo do Windows. Se ainda não tiver WSL, execute no PowerShell como administrador:

```powershell
wsl --install -d Ubuntu
```

Reinicie se solicitado. Abra o Ubuntu, instale Python e Node.js nele e siga os mesmos passos de Linux/macOS.

**Terminal 1 — API:**

```bash
cd backend
python3.12 -m venv venv
source venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
python -m uvicorn main:app --reload --port 8000
```

**Terminal 2 — app:**

```bash
cd frontend
npm ci
npm run dev
```

Abra [localhost:5173](http://localhost:5173) e use **Registrar visita** para enviar um relato de teste por texto. Depois, veja o caso no **Painel UBS**. A documentação interativa da API fica em [localhost:8000/docs](http://localhost:8000/docs).

### Configuração

A demonstração local funciona sem chave e sem login. Use apenas dados fictícios.

| Variável | Para que serve |
| --- | --- |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | A chave ativa a estruturação com Gemini; o modelo padrão é `gemini-2.5-flash`. Sem chave ou com `IA_MOCK=1`, a ficha é simulada. |
| `TRANSCRICAO`, `WHISPER_MODEL` | O padrão é transcrição local por Whisper; o modelo pode ser baixado no primeiro uso. `TRANSCRICAO=gemini` envia o áudio ao Gemini, salvo se `ENVIAR_AUDIO_IA=0`. |
| `USUARIOS`, `DB_KEY` | Configuram, respectivamente, o login por perfil (`acs` ou `ubs`) e a criptografia do banco local. Veja [`backend/.env.example`](backend/.env.example). |
| `VITE_API_URL` | Opcional no frontend. O padrão é `/api`, encaminhado pelo Vite à porta 8000. Para chamadas diretas de outra origem, confira `CORS_ORIGINS` no backend. |

## API: rotas principais

| Rota | O que faz |
| --- | --- |
| `GET /pacientes` e `GET /pacientes/{paciente_id}/visitas` | Listam pacientes e o histórico de visitas. |
| `POST /visitas` | Registra uma visita com `paciente_id` e `relato_texto` ou `audio` em formulário multipart. |
| `GET /fila-ubs` e `GET /visitas/{visita_id}` | Consultam a fila de triagem e a ficha de um caso. |
| `PATCH /visitas/{visita_id}/validacao` | Registra a revisão da equipe da UBS. |
| `GET /radar` e `GET /busca-ativa` | Mostram indicadores por microárea e a lista de busca ativa. |
| `GET /whatsapp/webhook` e `POST /whatsapp/webhook` | Verificam o webhook e recebem mensagens da Meta, respectivamente. |

Exemplo no modo demo, usando o paciente fictício `p1`:

```bash
curl -X POST http://localhost:8000/visitas \
  -F 'paciente_id=p1' \
  -F 'relato_texto=Paciente relata tontura desde ontem.'
```

## Canal WhatsApp (opcional)

Um ACS autorizado envia áudio ou texto ao número da Cloud API da Meta. O bot tenta identificar o paciente na microárea do ACS pelo relato; quando não consegue, pede que o ACS escolha pelo código. A visita segue para a mesma fila da UBS usada pelo app.

No `backend/.env`, configure `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` e `WHATSAPP_ACS` (formato `numero|microarea|nome`, separados por `;` para vários ACS). Na Meta, aponte para `https://<seu-endereço>/whatsapp/webhook` e assine o evento `messages`. Veja o [passo a passo do backend](backend/README.md#canal-whatsapp-demo-grátis-com-o-número-de-teste-da-meta) e as [notas de privacidade](backend/LGPD.md).

## Testes

Com o ambiente virtual ativado, rode `python -m pytest -q tests` em `backend/`. Os testes não exigem chaves do Gemini ou da Meta. Para verificar a compilação do app, rode `npm run build` em `frontend/`.
