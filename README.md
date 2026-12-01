# PortaAporta — Copiloto de Visita Domiciliar do ACS

![PortaAporta — o ACS fala o que viu, a UBS sabe por onde começar](docs/capa.png)

> O ACS fala o que viu na casa. A UBS recebe uma ficha formal, a prioridade explicada e o retrato do bairro.
> **A IA sugere, a equipe valida. Não é diagnóstico.**

Projeto de hackathon (IA Brasil) com dados fictícios. Município padrão: João Pessoa/PB, com 24 bairros como microáreas.

## O que é

O Agente Comunitário de Saúde (ACS) faz visitas de casa em casa. Hoje, ele registra essas visitas em fichas de papel (CDS) ou no app e-SUS Território, em formulários de caixinhas. Quase tudo o que ele ouve na casa se perde.

O PortaAporta é um copiloto para o ACS e para a equipe da Unidade Básica de Saúde (UBS):

1. **ACS:** registra a visita falando (áudio) ou escrevendo, no app ou pelo WhatsApp. O app funciona sem internet e reenvia sem duplicar.
2. **IA:** transcreve o áudio e transforma o relato em uma **ficha estruturada** (`FichaIA`). A ficha traz sintomas, medicação, mobilidade, necessidades, medidas citadas (pressão, glicemia, temperatura, peso) e com quem a pessoa mora, com o trecho do relato que sustenta cada campo.
3. **Regras determinísticas:** detectam **sinais de atenção explicáveis**, sugerem uma **prioridade** e **comparam com a visita anterior** ("parou o remédio", "nova queda").
4. **Equipe da UBS:** recebe uma **fila ordenada por prioridade**, lê o **relatório dos sintomas** e os **próximos passos sugeridos**, corrige a ficha, valida a decisão e manda **tarefas de volta ao ACS**.
5. **Gestão:** enxerga o **território** com o radar da microárea, o **mapa de calor** (17 tipos de sinal em 24 bairros, só contagens), a **busca ativa** de quem está sem acompanhamento e os indicadores oficiais do **Observatório da Saúde Pública**.

## Impacto

- **Menos papelada para o ACS:** um relato falado de 1 minuto vira a ficha formal, em vez de caixinhas preenchidas à mão e digitadas depois.
- **Nenhuma visita perdida:** a visita fica salva no celular sem sinal e mostra quando foi "recebida pela UBS".
- **A UBS age antes:** os casos com sinal de alarme (gestante com dor de cabeça forte, idoso confuso, falta de ar) sobem para o topo da fila, com o motivo, antes de virarem emergência.
- **Informação que hoje se perde passa a contar:** remédio que acabou, fome, cuidador sobrecarregado, casa com mofo. Os determinantes sociais aparecem como necessidade, com a sugestão de acionar o CRAS.
- **Visão do bairro:** a coordenação vê onde se concentram dengue, quedas, hipertensão ou insegurança alimentar e planeja mutirões e visitas.

## O que tem de inovador

| | Ficha de papel (CDS) | e-SUS Território e similares | PortaAporta |
| --- | --- | --- | --- |
| Registro | Caneta e caixinhas | Formulário com opções fixas | O ACS fala, e a ficha sai em texto formal |
| O que fica guardado | O que coube nas caixas | O que estava nas opções | Tudo o que foi dito, com o trecho do relato como prova |
| Sem internet | Precisa digitar depois | Sincroniza depois | Fila offline, reenvio sem duplicar e confirmação de recebimento |
| O que a UBS recebe | Papel | Produção para relatório | Fila por prioridade, com o motivo de cada alerta e os próximos passos |
| Visita anterior | Não compara | Não compara | Mostra o que mudou |
| Território | Feito à mão | Cadastro e relatórios | Radar, mapa de calor, busca ativa e indicadores oficiais |
| Volta UBS → ACS | Recado verbal | Não tem | Tarefas que voltam respondidas na próxima visita |

Outros diferenciais:
- **IA explicável:** os alertas e a prioridade vêm de regras fixas, com negações tratadas ("nega febre", "nem caiu") e o trecho citado. A IA generativa só organiza o texto.
- **Privacidade por padrão:** nomes, CPF, telefone, endereço e bairro são removidos (regex + spaCy) antes de qualquer envio à IA.
- **Humano no controle:** nada vira diagnóstico, prescrição ou encaminhamento automático. As sugestões só preenchem o formulário até a equipe clicar em "Registrar decisão".

## Como seria aplicado na vida real

- **Dia do ACS:** depois de cada casa, grava um áudio no app ou manda pelo WhatsApp. Sem sinal, a visita espera no celular. No fim do dia, vê as tarefas que a UBS pediu.
- **Dia da UBS:** a enfermeira abre o Painel de manhã, começa pela "Revisão prioritária", lê o relatório dos sintomas, corrige a ficha se precisar, registra a conduta e pede ao ACS o que conferir na próxima visita.
- **Coordenação e Secretaria:** usam o mapa de calor e a busca ativa para planejar ações (ex.: foco de dengue num bairro) e acompanhar os indicadores do município.
- **Implantação:** piloto em uma UBS com 5 a 10 ACS; login por perfil (ACS/UBS); banco criptografado; servidor do município. O passo seguinte é exportar a ficha validada para o e-SUS APS (PEC/CDS), para não haver digitação dupla.
- **Requisitos:** celular Android simples, ou só o WhatsApp; um servidor com Python; chave do Gemini opcional (sem ela, tudo roda localmente com regras).

## Ferramentas, modelos e APIs

| Camada | O que usamos | Para quê |
| --- | --- | --- |
| Backend | Python 3.12, FastAPI, Pydantic, Uvicorn | API, validação dos dados e da `FichaIA` |
| Frontend | React 19, TypeScript, Vite, React Router, CSS próprio (design system PortaAporta) | Painel da UBS, registro do ACS, ficha, território |
| Mapa | Leaflet + OpenStreetMap | Mapa de calor por bairro |
| Transcrição | Whisper local (`faster-whisper`) ou Gemini | Áudio do ACS → texto, em português |
| Estruturação | Google Gemini (`gemini-2.5-flash`, SDK `google-genai`) com saída em JSON validada por Pydantic; extrator local por regras como alternativa | Relato → `FichaIA` |
| Anonimização | Regex + spaCy (`pt_core_news_sm`) | Remover dados pessoais antes da IA |
| Sinais e prioridade | Regras determinísticas em Python (`sinais.py`, `comparacao.py`, `decisoes.py`) | Alertas explicáveis, comparação e próximos passos |
| WhatsApp | Meta WhatsApp Cloud API (Graph API v21.0), webhook com assinatura HMAC | Receber áudio/texto do ACS e responder |
| Dados públicos | API do Observatório da Saúde Pública e API de localidades do IBGE | Indicadores do município ligados ao caso |
| Persistência | JSON local com trava e criptografia opcional (`cryptography`) | Demo sem banco externo |
| Offline | Fila no `localStorage` com chave de idempotência | Visitas sem sinal |
| Testes | pytest (146 testes), `tsc`, oxlint | Regras, segurança, território e WhatsApp |
| Design | Skills de design de interface e animação em `.agents/skills/` | Acabamento da interface |

## Arquitetura

```
ACS (app / WhatsApp) ──► FastAPI ──► anonimização ──► Whisper/Gemini ──► FichaIA
                            │                                            │
                            ▼                                            ▼
                     regras de sinais ◄──────────── comparação com a visita anterior
                            │
                            ▼
           fila da UBS · ficha · próximos passos · tarefas ACS · território · mapa de calor
```

Módulos principais do backend:

| Arquivo | Responsabilidade |
| --- | --- |
| `main.py` | Rotas da API, fila, validação e tarefas |
| `ia.py` | Transcrição, anonimização, Gemini e extrator local |
| `sinais.py` | Regras de alerta, negações e prioridade |
| `comparacao.py` | Diferenças entre a visita atual e a anterior |
| `decisoes.py` | Próximos passos sugeridos para a UBS |
| `territorio.py` | Radar, busca ativa e mapa de calor |
| `observatorio.py` | Indicadores do Observatório da Saúde Pública |
| `whatsapp.py` | Webhook e conversa do canal WhatsApp |
| `registro.py` | Gravação da visita e cadastro na primeira visita |
| `seguranca.py`, `storage.py` | Login, auditoria, limites e banco JSON |

## Limites

- Protótipo com dados fictícios, sem validação clínica formal das regras.
- As sugestões não substituem o julgamento da equipe nem protocolos do Ministério da Saúde.
- O WhatsApp real exige token válido da Meta, um endereço HTTPS público e a lista de ACS autorizados.

## Estrutura

- `frontend/`: app React, TypeScript e Vite com a interface PortaAporta: registro de visitas, painel da UBS, fichas, território e mapa de calor.
- `backend/`: API FastAPI, integrações com Gemini, WhatsApp e Observatório da Saúde Pública, regras de alerta e armazenamento local em JSON.
- `backend/data/db.json`: dados fictícios usados na primeira execução. As alterações vão para `backend/data/db.local.json` por padrão.

## Atualizando na sua máquina

Pare a API e o frontend. Na pasta do repositório, com as alterações locais salvas, rode na primeira vez:

```bash
git fetch origin
git switch --track origin/devin/1795881057-observatorio
```

Se já estiver nessa branch, use `git pull --ff-only`. Reinstale as dependências e reinicie a API e o app seguindo os comandos abaixo. Mantenha seu `backend/.env` e o banco local; compare as opções do seu `.env` com as do novo `.env.example`. No Windows, rode os comandos no WSL.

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
test -f .env || cp .env.example .env
python -m uvicorn main:app --reload --port 8000
```

**Terminal 2 — app:**

```bash
cd frontend
npm ci
npm run dev
```

Abra [localhost:5173](http://localhost:5173) e use **Registrar visita** para enviar um relato de teste por texto. Depois, veja o caso no **Painel UBS**. A documentação interativa da API fica em [localhost:8000/docs](http://localhost:8000/docs).

Na aba **Território**, selecione um município para comparar seus indicadores oficiais do Observatório da Saúde Pública com a última visita de cada paciente. As fichas também mostram os indicadores relevantes ao caso, quando houver.

### Configuração

A demonstração local funciona sem chave e sem login. Use apenas dados fictícios.

| Variável | Para que serve |
| --- | --- |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | A chave ativa a estruturação com Gemini; o modelo padrão é `gemini-2.5-flash`. Sem chave ou com `IA_MOCK=1`, a ficha usa regras locais. |
| `TRANSCRICAO`, `WHISPER_MODEL` | O padrão é transcrição local por Whisper; o modelo pode ser baixado no primeiro uso. `TRANSCRICAO=gemini` envia o áudio ao Gemini, salvo se `ENVIAR_AUDIO_IA=0`. |
| `USUARIOS`, `DB_KEY` | Configuram, respectivamente, o login por perfil (`acs` ou `ubs`) e a criptografia do banco local. Veja [`backend/.env.example`](backend/.env.example). |
| `CODIGO_CADASTRO_UBS` | Código que a equipe da UBS informa para criar o cadastro com perfil UBS. Sem ele definido, ninguém se cadastra como UBS pela tela. |
| `CODIGO_CADASTRO` | Opcional. Quando definido, a tela "Criar cadastro" só aceita quem informar esse código da unidade. Sem nenhuma conta, o app abre em modo demo; o primeiro cadastro passa a exigir login para todos. |
| `VITE_API_URL` | Opcional no frontend. O padrão é `/api`, encaminhado pelo Vite à porta 8000. Para chamadas diretas de outra origem, confira `CORS_ORIGINS` no backend. |

## API: rotas principais

| Rota | O que faz |
| --- | --- |
| `GET /pacientes` e `GET /pacientes/{paciente_id}/visitas` | Listam pacientes e o histórico de visitas. |
| `POST /visitas` | Registra uma visita com `paciente_id` e `relato_texto` ou `audio` em formulário multipart. |
| `GET /fila-ubs` e `GET /visitas/{visita_id}` | Consultam a fila de triagem e a ficha de um caso. |
| `PATCH /visitas/{visita_id}/validacao` | Registra a revisão da equipe da UBS. |
| `GET /radar`, `GET /busca-ativa` e `GET /territorio/mapa-calor` | Mostram sinais por microárea, a lista de busca ativa e o mapa por bairro. |
| `GET /observatorio` e `GET /visitas/{visita_id}/contexto-municipal` | Consultam os indicadores no território e o contexto municipal da visita. |
| `GET /whatsapp/webhook` e `POST /whatsapp/webhook` | Verificam o webhook e recebem mensagens da Meta, respectivamente. |

Exemplo no modo demo, usando o paciente fictício `p1`:

```bash
curl -X POST http://localhost:8000/visitas \
  -F 'paciente_id=p1' \
  -F 'relato_texto=Paciente relata tontura desde ontem.'
```

## Canal WhatsApp (opcional)

Um ACS autorizado envia áudio ou texto ao número da Cloud API da Meta. O bot tenta identificar o paciente na microárea do ACS pelo relato; se não houver um cadastro e o relato informar nome e idade, pode cadastrar um novo paciente. Caso contrário, pede que o ACS escolha pelo código. A visita entra no mesmo banco e na mesma fila da UBS, com a indicação **recebida pelo WhatsApp** na ficha. Quando é a visita mais recente do paciente e atende a um indicador, também conta no resumo do Território.

No `backend/.env`, configure `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` e `WHATSAPP_ACS` (formato `numero|microarea|nome`, com a microárea igual à do cadastro; separe vários ACS por `;`). Na Meta, aponte para `https://<seu-endereço>/whatsapp/webhook` e assine o evento `messages`. Veja o [passo a passo do backend](backend/README.md#canal-whatsapp-demo-grátis-com-o-número-de-teste-da-meta) e as [notas de privacidade](backend/LGPD.md).

## Testes

Com o ambiente virtual ativado, rode `python -m pytest -q tests` em `backend/`. Os testes não exigem chaves do Gemini ou da Meta. Para verificar a compilação do app, rode `npm run build` em `frontend/`.
