# Privacidade e limites (protótipo de hackathon)

- Só dados sintéticos: os pacientes e relatos em `data/db.json` são fictícios.
- **Áudio:** com `TRANSCRICAO=local` (padrão), o áudio é transcrito no próprio servidor (faster-whisper) e descartado; só o texto anonimizado vai ao Gemini. Arquivos que não decodificam como áudio, ou com mais de 120 s, são recusados. `TRANSCRICAO=gemini` volta a enviar o áudio ao Gemini (bloqueável com `ENVIAR_AUDIO_IA=0`).
- **Anonimização** (`ia.anonimizar()`), antes de qualquer envio à IA: CPF, CNS, CEP, telefone, RG, data de nascimento, endereço, bairro, nomes após Dona/Seu/Sr./Sra., o nome do paciente (só com maiúscula, para não apagar palavras comuns) e nomes de pessoas detectados pelo modelo local spaCy `pt_core_news_sm`. É uma redução de risco, não garantia: o modelo erra, e o prompt também proíbe identificadores na ficha.
- **Registro guardado:** o relato salvo no banco local mantém o nome do paciente, para o documento da visita ficar completo, mas perde documentos, telefone e endereço (`ia.remover_identificadores()`). Sem chave do Gemini, a ficha é preenchida por regras locais e nenhum texto sai do servidor.
- **Prompt injection:** o relato vai entre `<relato>` e o prompt manda tratá-lo só como dado. A prioridade vem das regras, nunca do modelo.
- **Login** (`USUARIOS`): usuário e senha (hash scrypt). A sessão fica num cookie HttpOnly, SameSite=Strict, expira em `SESSAO_HORAS` e é revogada no logout. Mutações exigem o cabeçalho `X-Requested-With`. ACS registra e consulta; só UBS registra decisão, e o revisor vem da sessão. Tentativas de login limitadas a 5/min.
- **Auditoria:** login, logout, leitura da fila, das fichas e do histórico, registro e validação ficam em `data/acessos.local.jsonl` (fora do git, permissão 600), sem conteúdo clínico.
- **Banco:** `data/db.json` é só a carga inicial. As gravações vão para `data/db.local.json` (fora do git, permissão 600), criptografado com Fernet quando `DB_KEY` está definido.
- **Modo offline:** visitas registradas sem internet ficam no IndexedDB do navegador do ACS (sem criptografia) até o envio, e a lista de pacientes fica em cache no `localStorage`. O service worker guarda só os arquivos do app, nunca respostas da API. Cada visita leva um `id_local`, e o reenvio devolve a mesma visita em vez de duplicar.
- Limite de registros por usuário (ou IP sem login), tamanho máximo do relato e lista de formatos de áudio aceitos.
- A IA não diagnostica nem prescreve. Prioridade, prazo e conduta são sempre validados por um profissional, e a decisão fica no `historico_revisao`.
- Uso real ainda exigiria revisão clínica, avaliação de privacidade/LGPD, login institucional (gov.br/e-SUS), sessões persistentes entre processos e política de retenção.
