# Privacidade e limites (protótipo de hackathon)

- Só dados sintéticos: os pacientes e relatos em `data/db.json` são fictícios.
- `ia.anonimizar()` remove CPF, CNS, CEP, telefone e endereço do texto antes da estruturação pelo Gemini, e o prompt proíbe identificadores na ficha.
- O áudio não tem como ser anonimizado antes da transcrição: ele é enviado ao Gemini para transcrever, e só a transcrição passa pela anonimização. Uso real exigiria transcrição local ou acordo de tratamento de dados com o provedor.
- Não há log do relato nem do áudio. O áudio é processado em memória e não é salvo.
- A IA não diagnostica nem prescreve. Prioridade, prazo e conduta são sempre validados por um profissional, e a decisão fica no `historico_revisao`.
- `ia.anonimizar()` também remove o nome do paciente, nomes após Dona/Seu/Sr./Sra., RG, data de nascimento e bairro. O texto salvo é sempre o anonimizado, inclusive no modo simulado. A remoção é por regex e não cobre todos os casos (ex.: nomes de terceiros sem pronome de tratamento).
- `ENVIAR_AUDIO_IA=0` bloqueia o envio de áudio ao Gemini.
- `data/db.json` é só a carga inicial fictícia. As gravações vão para `data/db.local.json` (fora do git, permissão 600), criptografado com Fernet quando `DB_KEY` está definido.
- Com `API_TOKENS`, cada rota exige token: ACS registra e consulta; só UBS registra decisão, e o revisor vem do token. Há limite de registros por IP, tamanho máximo do relato e lista de formatos de áudio aceitos.
- Uso real ainda exigiria revisão clínica, avaliação de privacidade/LGPD, login institucional, transcrição local do áudio e política de retenção.
