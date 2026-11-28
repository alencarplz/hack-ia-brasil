# Privacidade e limites (protótipo de hackathon)

- Só dados sintéticos: os pacientes e relatos em `data/db.json` são fictícios.
- `ia.anonimizar()` remove CPF, CNS, CEP, telefone e endereço do texto antes da estruturação pelo Gemini, e o prompt proíbe identificadores na ficha.
- O áudio não tem como ser anonimizado antes da transcrição: ele é enviado ao Gemini para transcrever, e só a transcrição passa pela anonimização. Uso real exigiria transcrição local ou acordo de tratamento de dados com o provedor.
- Não há log do relato nem do áudio. O áudio é processado em memória e não é salvo.
- A IA não diagnostica nem prescreve. Prioridade, prazo e conduta são sempre validados por um profissional, e a decisão fica no `historico_revisao`.
- Uso real exigiria revisão clínica, avaliação de privacidade/LGPD, controle de acesso e política de retenção.
