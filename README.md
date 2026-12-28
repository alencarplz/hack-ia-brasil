# PortaAporta — o cuidado começa na porta

![Hackathon IA Brasil](https://img.shields.io/badge/Hackathon-IA%20Brasil-blue)
![Dados fictícios](https://img.shields.io/badge/dados-fict%C3%ADcios-orange)
![Demo no ar](https://img.shields.io/badge/demo-portaaporta.vercel.app-green)

![PortaAporta — o ACS fala o que viu, a UBS sabe por onde começar](docs/capa.png)

**Copiloto de visita domiciliar para Agentes Comunitários de Saúde (ACS) e equipes de Unidade Básica de Saúde (UBS).** O ACS fala o que viu na casa; a UBS recebe uma ficha formal, a prioridade explicada e o retrato do bairro.

> **A IA sugere, a equipe valida. Não é diagnóstico.**

**Demo pública (dados fictícios, sem login):** https://portaaporta.vercel.app

[Problema](#1-o-problema-central) · [O que construímos](#3-o-que-construímos) · [Demonstração](#4-demonstração-visual) · [Diferencial](#5-nosso-diferencial) · [Dados e limitações](#6-dados-evidências-e-limitações) · [Como rodar](#7-como-rodar-e-estrutura-do-repositório) · [Guia técnico](GUIA-TECNICO.md)

---

## 1. O problema central

Uma parcela relevante das internações no SUS é considerada evitável com atenção primária oportuna — ou seja, com a UBS enxergando cedo o que está acontecendo no território e agindo antes de o quadro virar emergência. `[PENDENTE / VERIFICAR FONTE: percentual e fonte oficial das internações evitáveis — o número exato ainda não foi confirmado neste repositório; tratar qualquer valor como hipótese até citar a fonte]`

Quem está mais perto de perceber esse risco é o **Agente Comunitário de Saúde**: ele entra na casa, ouve que o remédio acabou, vê a queda do idoso, nota a gestante com dor de cabeça forte. O problema é o que acontece depois da porta: esse relato, rico e urgente, precisa atravessar formulários de caixinhas, papel e digitação tardia até virar informação acionável na UBS. No caminho, perde-se contexto — e tempo.

O PortaAporta encurta esse caminho: transforma a fala do agente, na porta da casa, em ficha estruturada, prioridade explicada e tarefa de volta, sem pedir que ele preencha mais um formulário.

## 2. O problema que resolvemos

Hoje o ACS registra as visitas em fichas de papel (CDS) ou no app e-SUS Território, em formulários de opções fixas. A fricção é concreta:

- **O relato não cabe nas caixinhas.** "Parou o remédio porque acabou na farmácia", "cuidadora exausta", "casa com mofo e criança tossindo" — determinantes sociais e detalhes clínicos que não têm campo próprio tendem a se perder ou virar anotação solta.
- **Perda de contexto e de prova.** Quando a informação chega à UBS, chega resumida e sem o trecho original que a sustenta; a equipe não sabe o que foi dito, nem o que mudou desde a visita anterior.
- **Retrabalho na triagem.** Sem prioridade explícita nem motivo do alerta, a equipe precisa reler tudo para decidir por onde começar — ou decide pela ordem de chegada.
- **Comunicação de volta fraca.** O que a UBS pede para a próxima visita volta como recado verbal, sem registro nem confirmação.
- **Território invisível.** Somar sinais por bairro (quedas, dengue, insegurança alimentar) é trabalho manual, então a gestão planeja no escuro.

**Nosso objetivo:** levar o que foi visto na visita até a UBS de forma clara, com o motivo de cada alerta à vista, deixando a decisão com a equipe de saúde.

| Pessoa | O que ganha |
| --- | --- |
| Agente de saúde (ACS) | Registra falando, mesmo sem internet, e recebe os pedidos da UBS |
| Equipe da UBS | Fila por prioridade, ficha com o motivo do alerta e próximos passos sugeridos |
| Gestão | Radar do território, mapa de calor, busca ativa e indicadores do município |

## 3. O que construímos

Um copiloto web completo, do registro na porta à decisão na UBS, com página de apresentação do projeto e sistema funcional. Município padrão da demonstração: **João Pessoa/PB, com 24 bairros como microáreas** e dados fictícios.

```mermaid
flowchart LR
  A[Agente fala ou escreve] --> B[Sistema organiza a ficha]
  B --> C[Regras apontam sinais de atenção]
  C --> D[UBS confere e valida]
  D --> E[Tarefa volta para o agente]
```

### 3.1 Registro da visita por voz ou texto

- **Entra:** o ACS escolhe um paciente cadastrado (ou cadastra na primeira visita), vê os pedidos que a UBS deixou para aquela visita e grava um áudio ou escreve o relato, no app ou pelo WhatsApp.
- **Faz:** envia o relato à API (`POST /visitas`, multipart com `paciente_id` e `relato_texto` ou `audio`); sem internet, o registro espera numa **fila offline no aparelho** (`localStorage`, com chave de idempotência) e reenvia sem duplicar quando o sinal volta, mostrando a confirmação de recebimento pela UBS.
- **Sai:** a visita registrada e visível na fila da UBS, com a origem indicada (app ou WhatsApp).

### 3.2 Transcrição e anonimização

- **Entra:** o áudio do relato.
- **Faz:** transcreve em português com **Whisper local** (`faster-whisper`, padrão — o áudio não sai da máquina) ou, se configurado, via Gemini. Antes de qualquer envio a IA externa, **remove dados pessoais** (nomes, CPF, telefone, endereço e bairro) com regex + spaCy (`pt_core_news_sm`).
- **Sai:** o texto do relato, pronto para estruturação sem expor identificadores.

### 3.3 Ficha estruturada (`FichaIA`)

- **Entra:** o relato transcrito/escrito, já anonimizado.
- **Faz:** organiza o texto em ficha formal com **sintomas, medicação e adesão, mobilidade, necessidades relatadas, medidas citadas** (pressão, glicemia, temperatura, peso), **com quem a pessoa mora** e próximo acompanhamento — cada campo acompanhado do **trecho do relato que o sustenta**. A estruturação usa o Gemini (`gemini-2.5-flash`, saída JSON validada por Pydantic) quando há chave; sem chave ou com `IA_MOCK=1`, um **extrator local por regras** faz o mesmo trabalho, sem internet.
- **Sai:** a ficha legível pela equipe, com a frase original ao lado de cada campo.

### 3.4 Sinais de atenção, prioridade e comparação

- **Entra:** a ficha e o histórico do paciente.
- **Faz:** **regras determinísticas** (não a IA generativa) detectam sinais de atenção — incluindo o tratamento de negações ("nega febre", "nem caiu") —, sugerem uma **prioridade** (Olhar hoje / Nesta semana / Rotina) e **comparam com a visita anterior** ("parou o remédio", "nova queda"). Necessidades sociais aparecem como necessidade, com sugestão de acionar o CRAS quando cabível.
- **Sai:** alertas explicáveis, cada um com a regra e o motivo ("Por que este alerta?"), prontos para a equipe conferir.

### 3.5 Painel da UBS, validação e tarefas de volta

- **Entra:** as visitas registradas pelos agentes.
- **Faz:** apresenta a **fila do dia ordenada por prioridade**, com filtros por urgência e status; ao abrir um caso, mostra o relato original com trechos destacados, a ficha organizada, o **relatório dos sintomas** e os **próximos passos sugeridos**. A equipe corrige a ficha, registra a conduta em **"Registrar decisão"** (`PATCH /visitas/{id}/validacao`) e deixa **tarefas/pedidos para o ACS**, que aparecem na próxima visita daquele paciente.
- **Sai:** decisão humana registrada e o ciclo fechado UBS → ACS. Nada vira diagnóstico, prescrição ou encaminhamento automático.

### 3.6 Território: radar, mapa de calor e busca ativa

- **Entra:** todas as visitas e sinais do período.
- **Faz:** o **radar** resume cada microárea nos últimos 14 dias (pacientes, visitas, casos prioritários e pendentes por bairro); o **mapa de calor** (Leaflet + OpenStreetMap) mostra a concentração de **17 tipos de sinal em 24 bairros, só com contagens, sem nomes**; a **busca ativa** lista quem está sem acompanhamento.
- **Sai:** a gestão enxerga onde olhar primeiro e planeja mutirões e visitas com base no território.

### 3.7 Indicadores oficiais do município

- **Entra:** o município selecionado e os casos em tela.
- **Faz:** consulta a **API do Observatório da Saúde Pública** e a **API de localidades do IBGE**; na aba Território, compara os indicadores oficiais com a última visita de cada paciente, e nas fichas mostra os indicadores relevantes ao caso, quando houver.
- **Sai:** contexto municipal ligado ao caso, sem sair do sistema.

### 3.8 Canal WhatsApp (opcional)

- **Entra:** áudio ou texto de um ACS autorizado, enviado ao número da **Meta WhatsApp Cloud API** (webhook com assinatura HMAC).
- **Faz:** identifica o paciente na microárea do ACS pelo relato; se não houver cadastro e o relato trouxer nome e idade, cadastra; senão, pede a escolha pelo código. A visita entra no mesmo banco e na mesma fila, marcada como **recebida pelo WhatsApp**.
- **Sai:** o mesmo fluxo do app, para o agente que prefere o WhatsApp. O envio real exige token da Meta e endereço HTTPS público (ver [guia técnico](GUIA-TECNICO.md)).

### 3.9 Acesso, segurança e persistência

Login por perfil (`acs`/`ubs`) quando `USUARIOS` está configurado; sem ele, modo demo aberto. Banco JSON local com trava entre processos e **criptografia opcional** (`DB_KEY`, Fernet), auditoria de acessos, limite de requisições e anonimização antes da IA. Detalhes e limites em [backend/LGPD.md](backend/LGPD.md).

### 3.10 Página de apresentação

A raiz do site apresenta o projeto para visitantes e banca: o problema, o trabalho do agente em cinco etapas, exemplos "do relato à decisão" com dados fictícios e o acesso ao sistema (**Gravar uma visita** / **Abrir sistema**). As fotos são ilustrativas, geradas por IA, e não indicam apoio do SUS.

## 4. Demonstração visual

Os prints abaixo usam dados fictícios.

![Página inicial do PortaAporta](docs/telas/01-inicio.jpg)
*Página inicial: a ideia central — "o cuidado começa na porta" — com acesso direto ao registro e ao sistema.*

![Nova visita](docs/telas/05-registrar.jpg)
*Nova visita: o ACS escolhe o paciente, vê os pedidos da UBS e registra falando ou escrevendo; sem internet, o registro espera na fila do aparelho.*

![Painel da UBS](docs/telas/06-painel.jpg)
*Painel da UBS: a fila do dia separada por urgência — Olhar hoje, Nesta semana e Rotina.*

![Ficha do caso](docs/telas/10-ficha.jpg)
*Ficha do caso: relato original, ficha organizada e o "Por que este alerta?" com a regra e o motivo, para a equipe validar.*

![Território](docs/telas/07-territorio.jpg)
*Território: radar de cada microárea nos últimos 14 dias para a gestão decidir onde olhar primeiro.*

![Mapa de calor](docs/telas/08-mapa.jpg)
*Mapa de calor: concentração dos sinais por bairro, só contagens, sem nomes de pessoas.*

![WhatsApp](docs/telas/09-whatsapp.jpg)
*WhatsApp: as visitas recebidas pelo canal entram na mesma fila da UBS.*

Mais telas (problema e objetivo, o trabalho do agente, do relato à decisão): `docs/telas/02-objetivo.jpg`, `docs/telas/03-agentes.jpg`, `docs/telas/04-como-funciona.jpg`. Para testar ao vivo: **https://portaaporta.vercel.app** (demo pública sem login, dados fictícios; a primeira chamada pode demorar ~1 minuto enquanto a API gratuita acorda).

## 5. Nosso diferencial

Não é um CRUD de visitas nem um chat genérico: é o fluxo real do ACS, desenhado para reduzir atrito na coleta e dar clareza operacional à UBS.

| | Ficha de papel (CDS) | e-SUS Território e similares | PortaAporta |
| --- | --- | --- | --- |
| Registro | Caneta e caixinhas | Formulário com opções fixas | O ACS fala, e a ficha sai em texto formal |
| O que fica guardado | O que coube nas caixas | O que estava nas opções | Tudo o que foi dito, com o trecho do relato como prova |
| Sem internet | Precisa digitar depois | Sincroniza depois | Fila offline, reenvio sem duplicar e confirmação de recebimento |
| O que a UBS recebe | Papel | Produção para relatório | Fila por prioridade, com o motivo de cada alerta e os próximos passos |
| Visita anterior | Não compara | Não compara | Mostra o que mudou |
| Território | Feito à mão | Cadastro e relatórios | Radar, mapa de calor, busca ativa e indicadores oficiais |
| Volta UBS → ACS | Recado verbal | Não tem | Tarefas que voltam respondidas na próxima visita |

- **IA explicável:** alertas e prioridade vêm de regras fixas, com negações tratadas e trecho citado; a IA generativa só organiza o texto.
- **Privacidade por padrão:** identificadores são removidos antes de qualquer IA externa; transcrição local é o padrão.
- **Humano no controle:** as sugestões só preenchem o formulário até a equipe clicar em "Registrar decisão".
- **Funciona sem chave e sem login:** a demonstração roda localmente com regras; Gemini e WhatsApp são opcionais.

## 6. Dados, evidências e limitações

### (a) Contexto de saúde pública

- A motivação — internações evitáveis com atenção primária oportuna e o papel do ACS na detecção precoce — é a hipótese de impacto do projeto. `[PENDENTE / VERIFICAR FONTE: percentual de internações evitáveis e fonte oficial (ex.: Ministério da Saúde / DATASUS) ainda não citados no repositório]`
- Os indicadores exibidos no sistema vêm da API do Observatório da Saúde Pública e da API de localidades do IBGE, consultadas em tempo de execução. `[PENDENTE / VERIFICAR FONTE: confirmar quais indicadores a API retorna hoje e sua periodicidade]`

### (b) Dados manipulados pelo app

- **Todos os dados da demonstração são fictícios** (pacientes, visitas e relatos de `backend/data/db.json`); nenhum dado real de paciente deve ser inserido na demo pública.
- Estruturas: pacientes, visitas com `FichaIA`, sinais e prioridade, tarefas da UBS, 24 bairros de João Pessoa/PB como microáreas e 17 tipos de sinal no mapa de calor (só contagens agregadas).
- Cobertura de testes declarada no guia técnico: **146 testes pytest** (regras, segurança, território e WhatsApp), além de `tsc` e oxlint no frontend. `[PENDENTE / VERIFICAR FONTE: confirmar a contagem atual de testes e percentual de cobertura, se for citar cobertura]`

### (c) Limitações atuais

- Protótipo de hackathon (IA Brasil), **sem validação clínica formal** das regras de alerta; as sugestões não substituem o julgamento da equipe nem protocolos do Ministério da Saúde.
- Não é um produto em uso no SUS e ainda não exporta para o e-SUS APS (PEC/CDS) — esse é o passo seguinte desenhado no guia técnico, junto de piloto em uma UBS.
- WhatsApp real exige token válido da Meta, endereço HTTPS público e lista de ACS autorizados.
- Persistência em JSON local (demo sem banco externo); na demo pública, os dados voltam ao conjunto fictício a cada reinício do serviço.
- Latência de transcrição/estruturação não medida formalmente. `[PENDENTE / VERIFICAR FONTE: tempos típicos de transcrição e estruturação por relato]`

## 7. Como rodar e estrutura do repositório

### Jeito rápido (Linux, com Git, Python 3 e Node.js)

```bash
git clone https://github.com/alencarplz/hack-ia-brasil.git
cd hack-ia-brasil
bash iniciar.sh
```

Espere a mensagem **Pronto** e abra http://localhost:5173. Para parar, Ctrl+C. O modo local abre sem login; para exigir login: `LOGIN=1 bash iniciar.sh`. **Não publique na internet sem login usando dados reais** — a demo pública atual roda sem login apenas com dados fictícios (`DEMO_PUBLICO=1`).

| Problema | Solução |
| --- | --- |
| Erro 502 | O backend parou. Rode `bash iniciar.sh` e leia o erro no terminal. |
| Falha ao criar o `venv` | `sudo apt install python3-venv` |
| `fuser: not found` | `sudo apt install psmisc` |

### Manual (dois terminais)

Requisitos: **Python 3.12** e **Node.js 24 com npm**. No Windows, use o WSL (Ubuntu) — o armazenamento usa `fcntl`, que não existe no Python nativo do Windows.

```bash
# Terminal 1 — API
cd backend
python3.12 -m venv venv
source venv/bin/activate
python -m pip install -r requirements.txt
test -f .env || cp .env.example .env
python -m uvicorn main:app --reload --port 8000

# Terminal 2 — app
cd frontend
npm ci
npm run dev
```

Abra http://localhost:5173, use **Registrar visita** para enviar um relato de teste por texto e veja o caso no **Painel UBS**. Documentação interativa da API: http://localhost:8000/docs.

### Configuração (variáveis de ambiente)

A demonstração local funciona sem chave e sem login. Principais variáveis (`backend/.env.example` e `frontend/.env.example`):

| Variável | Para que serve |
| --- | --- |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Ativa a estruturação com Gemini (padrão `gemini-2.5-flash`). Sem chave ou com `IA_MOCK=1`, a ficha usa regras locais. |
| `TRANSCRICAO`, `WHISPER_MODEL`, `ENVIAR_AUDIO_IA` | Transcrição local por Whisper (padrão) ou via Gemini; `ENVIAR_AUDIO_IA=0` bloqueia o envio de áudio. |
| `USUARIOS`, `SESSAO_HORAS`, `COOKIE_SECURE` | Login por perfil (`login\|Nome\|papel\|hash`, papel `acs` ou `ubs`; hash via `python seguranca.py`). Vazio = demo aberta. |
| `DB_KEY`, `DB_PATH` | Criptografia (Fernet) e caminho do banco JSON local. |
| `ANONIMIZAR_NER`, `LIMITE_VISITAS_POR_MINUTO`, `CORS_ORIGINS` | Anonimização por spaCy, limite de requisições e origens permitidas. |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACS`, `WHATSAPP_API_VERSION` | Canal WhatsApp (Meta Cloud API). Sem `WHATSAPP_APP_SECRET`, o webhook responde 503. |
| `VITE_API_URL` (frontend) | Opcional; padrão `/api`, encaminhado pelo Vite à porta 8000. |
| `DEMO_PUBLICO` | `1` libera a demo pública sem login atrás de proxy/CDN (usado no deploy atual). Só com dados fictícios. |

### Testes

```bash
cd backend && python -m pytest -q tests   # sem chaves do Gemini ou da Meta
cd frontend && npm run build             # verifica a compilação do app
```

### Estrutura

```
hack-ia-brasil/
├── frontend/          # React 19 + TypeScript + Vite (registro, painel, ficha, território, mapa)
│   ├── src/           # interface PortaAporta (design system próprio)
│   └── vercel.json    # deploy: /api encaminhado ao backend
├── backend/           # FastAPI (Python 3.12)
│   ├── main.py        # rotas da API, fila, validação e tarefas
│   ├── ia.py          # transcrição, anonimização, Gemini e extrator local
│   ├── sinais.py      # regras de alerta, negações e prioridade
│   ├── comparacao.py  # diferenças entre a visita atual e a anterior
│   ├── decisoes.py    # próximos passos sugeridos para a UBS
│   ├── territorio.py  # radar, busca ativa e mapa de calor
│   ├── observatorio.py# indicadores do Observatório da Saúde Pública
│   ├── whatsapp.py    # webhook e conversa do canal WhatsApp
│   ├── registro.py    # gravação da visita e cadastro na primeira visita
│   ├── seguranca.py   # login, sessões, auditoria e limites
│   ├── storage.py     # banco JSON local com trava e criptografia opcional
│   ├── data/db.json   # dados fictícios da primeira execução
│   └── LGPD.md        # notas de privacidade
├── docs/              # capa e prints das telas (docs/telas/)
├── design/            # materiais de design do projeto
├── .agents/skills/    # skills de design de interface usadas no desenvolvimento (ferramenta, não faz parte do produto)
├── iniciar.sh         # sobe backend + site para demonstração local
├── render.yaml        # deploy do backend (Render)
├── GUIA-TECNICO.md    # arquitetura, rotas da API e implantação
└── README.md          # este arquivo
```

### Rotas principais da API

| Rota | O que faz |
| --- | --- |
| `GET /pacientes`, `GET /pacientes/{id}/visitas` | Pacientes e histórico de visitas |
| `POST /visitas` | Registra visita (`paciente_id` + `relato_texto` ou `audio`) |
| `GET /fila-ubs`, `GET /visitas/{id}` | Fila de triagem e ficha do caso |
| `PATCH /visitas/{id}/validacao` | Revisão/decisão da equipe da UBS |
| `GET /radar`, `GET /busca-ativa`, `GET /territorio/mapa-calor` | Território por microárea/bairro |
| `GET /observatorio`, `GET /visitas/{id}/contexto-municipal` | Indicadores e contexto municipal |
| `GET/POST /whatsapp/webhook` | Verificação e recebimento de mensagens da Meta |

---

**Situação do projeto:** protótipo de hackathon (IA Brasil), com dados fictícios. Não é um produto em uso no SUS e não substitui avaliação profissional. Arquitetura, implantação e limites em detalhes: [GUIA-TECNICO.md](GUIA-TECNICO.md) · Privacidade: [backend/LGPD.md](backend/LGPD.md).
