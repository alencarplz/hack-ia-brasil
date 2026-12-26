# PortaAporta

**O cuidado começa na porta.** Copiloto de visita domiciliar para Agentes Comunitários de Saúde (ACS) e equipes de Unidade Básica de Saúde (UBS).

> IA sugere, equipe valida. Não é diagnóstico.

[Problema](#o-problema) · [Como funciona](#como-funciona) · [Telas](#conheça-cada-tela) · [Como rodar](#como-rodar) · [Guia técnico](GUIA-TECNICO.md)

## O problema

O agente ouve muita coisa na porta de casa: um remédio que parou, uma queda, uma gestante que precisa de atenção. Quando isso fica no papel ou na memória, a equipe pode demorar a saber ou perder detalhes.

## Nosso objetivo

Levar o que foi visto na visita até a UBS de forma clara, com o motivo de cada alerta à vista, deixando a decisão com a equipe de saúde.

## Para quem é

| Pessoa | O que ganha |
|---|---|
| Agente de saúde | Registra falando e recebe os pedidos da UBS |
| Equipe da UBS | Fila por prioridade e ficha com o motivo do alerta |
| Gestão | Visão do território por bairro |

## Como funciona

```mermaid
flowchart LR
  A[Agente fala ou escreve] --> B[Sistema organiza a ficha]
  B --> C[Regras apontam sinais de atenção]
  C --> D[UBS confere e valida]
  D --> E[Tarefa volta para o agente]
```

## Conheça cada tela

Os prints usam dados fictícios. As fotos são ilustrativas, geradas por IA, e não indicam apoio do SUS.

## Para conhecer o projeto

### 1. Página inicial

![1. Página inicial](docs/telas/01-inicio.jpg)

**Quem usa:** quem está conhecendo o projeto

Apresenta a ideia central: o cuidado começa na porta.

- Fotos ilustrativas alternando ao fundo.
- **Gravar uma visita** vai direto para o registro.
- **Abrir sistema** leva ao painel; o botão **← Início** volta.

### 2. Problema e objetivo

![2. Problema e objetivo](docs/telas/02-objetivo.jpg)

**Quem usa:** visitantes e banca avaliadora

Explica por que o projeto existe.

- O que o agente ouve pode se perder no papel ou na memória.
- O objetivo é levar a informação à UBS de forma clara.
- Os balões mostram o caminho da mensagem e reagem ao mouse.

### 3. O trabalho do agente

![3. O trabalho do agente](docs/telas/03-agentes.jpg)

**Quem usa:** quem não conhece a função do ACS

Uma história em cinco etapas, que muda de foto conforme a rolagem.

- Famílias, gestantes e crianças, idosos, riscos e registro.
- Cada etapa mostra a fonte da informação.

### 4. Do relato à decisão

![4. Do relato à decisão](docs/telas/04-como-funciona.jpg)

**Quem usa:** visitantes

Três exemplos com dados fictícios.

- Áudio na visita, conversa em casa e validação na UBS.
- Mostra a frase relatada e o que ela gera para a equipe.

## Dentro do sistema

### 5. Nova visita

![5. Nova visita](docs/telas/05-registrar.jpg)

**Quem usa:** o agente de saúde

Onde a visita é registrada, falando ou escrevendo.

- Escolha um paciente cadastrado ou crie um novo.
- Veja os pedidos que a UBS deixou para esta visita.
- Toque no microfone e conte o que viu.
- Sem internet, o registro espera na fila do aparelho.

### 6. Painel da UBS

![6. Painel da UBS](docs/telas/06-painel.jpg)

**Quem usa:** o agente e a equipe da UBS

A fila do dia, separada por urgência.

- **Olhar hoje**, **Nesta semana** e **Rotina** filtram a lista.
- Cada linha mostra a pessoa, o bairro e o primeiro sinal.
- Toque em um caso para abrir a ficha.

### 7. Ficha do caso

![7. Ficha do caso](docs/telas/10-ficha.jpg)

**Quem usa:** a equipe de saúde

Reúne o que foi dito e explica cada alerta.

- Relato original, com os trechos importantes destacados.
- Ficha organizada: mobilidade, sintomas, medicação e necessidades.
- **Por que este alerta?** mostra a regra e o motivo.
- A equipe confere e valida. O sistema não decide sozinho.

### 8. Território

![8. Território](docs/telas/07-territorio.jpg)

**Quem usa:** a gestão da UBS

Um radar de cada microárea nos últimos 14 dias.

- Pacientes, visitas, casos prioritários e pendentes por bairro.
- Ajuda a decidir onde olhar primeiro.

### 9. Mapa de calor

![9. Mapa de calor](docs/telas/08-mapa.jpg)

**Quem usa:** a gestão da UBS

Concentração dos sinais por bairro, sem nomes de pessoas.

- Filtre por tipo de sinal e escolha os bairros.
- O fundo do mapa depende de internet.

### 10. WhatsApp

![10. WhatsApp](docs/telas/09-whatsapp.jpg)

**Quem usa:** o agente que prefere enviar mensagens

Visitas enviadas por WhatsApp entram na mesma fila.

- Contadores e filtros das mensagens recebidas.
- O envio real exige configurar a API da Meta (veja o guia técnico).

## Como rodar

Em Linux, com Git, Python 3 e Node.js instalados:

```bash
git clone https://github.com/alencarplz/hack-ia-brasil.git
cd hack-ia-brasil
bash iniciar.sh
```

Espere a mensagem **Pronto** e abra http://localhost:5173. Para parar, Ctrl+C.

O modo local abre sem login. Para exigir login: `LOGIN=1 bash iniciar.sh`. **Não publique na internet sem login.**

| Problema | Solução |
|---|---|
| Erro 502 | O backend parou. Rode `bash iniciar.sh` e leia o erro no terminal. |
| Falha ao criar o `venv` | `sudo apt install python3-venv` |
| `fuser: not found` | `sudo apt install psmisc` |

## Tecnologia e privacidade

Interface em React e TypeScript; API em FastAPI (Python). Os dados pessoais são tratados antes do uso de IA externa; os detalhes e os limites estão no [guia técnico](GUIA-TECNICO.md) e em [backend/LGPD.md](backend/LGPD.md).

## Situação do projeto

Protótipo de hackathon (IA Brasil), com dados fictícios. Não é um produto em uso no SUS e não substitui avaliação profissional.
