# Privacidade e limites (protótipo de hackathon)

- Só dados sintéticos: os pacientes e relatos em `data/db.json` são fictícios.
- `ia.anonimizar()` remove CPF, CNS, CEP, telefone e endereço antes de qualquer envio ao Gemini, e o prompt proíbe identificadores na ficha.
- Não há log do relato nem do áudio. O áudio é processado em memória e não é salvo.
- A IA não diagnostica nem prescreve. Prioridade, prazo e conduta são sempre validados por um profissional, e a decisão fica no `historico_revisao`.
- Uso real exigiria revisão clínica, avaliação de privacidade/LGPD, controle de acesso e política de retenção.
