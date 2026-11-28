# PortaAporta — Copiloto de Visita Domiciliar do ACS

![PortaAporta — o ACS fala o que viu, a UBS sabe por onde começar](docs/capa.png)

O PortaAporta ajuda Agentes Comunitários de Saúde (ACS) a registrar visitas domiciliares e equipes de Unidades Básicas de Saúde (UBS) a decidir quais casos revisar primeiro. Em vez de organizar relatos soltos à mão, o ACS envia texto ou áudio e o sistema monta uma ficha, destaca sinais de atenção e compara com a visita anterior. **A equipe de saúde decide; a sugestão automática não é diagnóstico.**

Projeto de hackathon (IA Brasil) com dados fictícios. Município padrão: João Pessoa/PB, com 24 bairros como microáreas.

[Como rodar](#como-rodar) · [Como atualizar](#atualizando-na-sua-máquina) · [Testes](#testes)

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
| Testes | pytest, `tsc`, oxlint | Regras, segurança, território e WhatsApp |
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
## O que você encontra no app

- **Painel UBS:** fila de triagem, ficha de cada visita e revisão pela equipe.
- **Território e mapa de calor:** sinais por bairro, busca ativa e comparação das visitas mais recentes com indicadores oficiais do Observatório da Saúde Pública.
- **WhatsApp do ACS:** relatos enviados ao número configurado viram visitas na mesma fila do app. As fichas identificam o canal de origem, e as visitas entram nos indicadores do território pelos mesmos critérios das visitas feitas no app.

O frontend está em `frontend/` (React e Vite); a API e os dados de demonstração ficam em `backend/` (FastAPI).

## Atualizando na sua máquina

Pare a API e o frontend. Na pasta do repositório, com as alterações locais salvas e na branch que você quer atualizar, rode `git pull --ff-only`. Preserve o `backend/.env` e o banco local, reinstale as dependências e reinicie a API e o app seguindo os passos abaixo.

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

## Testes

Com o ambiente virtual ativo, rode `python -m pytest -q tests` em `backend/`. Para verificar a compilação do frontend, rode `npm run build` em `frontend/`.
