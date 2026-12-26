# PortaAporta

**O cuidado começa na porta.** Copiloto de visita domiciliar para Agentes Comunitários de Saúde (ACS).

> IA sugere, equipe valida. Não é diagnóstico.

## O problema

O agente ouve muita coisa na porta de casa: um remédio que parou, uma queda, uma gestante que precisa de atenção. Quando isso fica no papel ou na memória, a equipe pode demorar a saber ou perder detalhes.

## Como funciona

1. **O agente fala** o que viu, em áudio ou texto. Sem sinal, o relato espera na fila do aparelho.
2. **O sistema organiza** a ficha e mostra o trecho que explica cada alerta.
3. **A UBS valida**, decide a prioridade e devolve a tarefa.

Também há painel da UBS, território, mapa de calor e envio por WhatsApp (precisa de configuração da Meta).

## Como rodar (Linux)

Precisa de Git, Python 3 e Node.js.

```bash
git clone https://github.com/alencarplz/hack-ia-brasil.git
cd hack-ia-brasil
bash iniciar.sh
```

Abra http://localhost:5173. Para parar, Ctrl+C. O modo local abre sem login; use `LOGIN=1 bash iniciar.sh` para exigir. **Não publique na internet sem login.**

| Problema | O que fazer |
|---|---|
| Erro 502 | O backend não está ligado. Rode `bash iniciar.sh` e leia o erro no terminal. |
| Falha ao criar o `venv` | No Ubuntu: `sudo apt install python3-venv` |
| `fuser: not found` | `sudo apt install psmisc` |

## Galeria

Imagens ilustrativas geradas por IA. Não são registros reais nem indicam apoio do SUS.

<table>
<tr><td width="50%"><img src="frontend/public/images/acs-bebe.jpg" alt="Registro falado na porta"><br><sub>Registro falado na porta</sub></td><td width="50%"><img src="frontend/public/images/acs-gestante.jpg" alt="Acompanhamento da gestante"><br><sub>Acompanhamento da gestante</sub></td></tr>
<tr><td width="50%"><img src="frontend/public/images/acs-idoso.jpg" alt="Cuidado com a pessoa idosa"><br><sub>Cuidado com a pessoa idosa</sub></td><td width="50%"><img src="frontend/public/images/acs-rua.jpg" alt="Visita na comunidade"><br><sub>Visita na comunidade</sub></td></tr>
<tr><td width="50%"><img src="frontend/public/images/revisao-ubs.jpg" alt="Validação na UBS"><br><sub>Validação na UBS</sub></td><td width="50%"><img src="frontend/public/images/visita-varanda.jpg" alt="Conversa em casa"><br><sub>Conversa em casa</sub></td></tr>
</table>

## Organização

| Pasta | Conteúdo |
|---|---|
| `backend/` | API em FastAPI, regras de alerta e testes |
| `frontend/` | Interface em React |
| `iniciar.sh` | Liga tudo |

Detalhes de arquitetura, privacidade e API: [GUIA-TECNICO.md](GUIA-TECNICO.md). Projeto de hackathon com dados fictícios.
