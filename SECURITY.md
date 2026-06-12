# Segurança

## Segredos que nunca devem ir para o GitHub

- `.env`
- `SUPABASE_SERVICE_ROLE_KEY`
- senhas reais
- tokens de API
- dados pessoais de clientes

## Recomendado para produção

- Trocar `ADMIN_PASSWORD` antes do primeiro start.
- Usar `ALLOW_REGISTRATION=false` se o painel for privado.
- Usar `CORS_ORIGIN` com domínio específico, não `*`.
- Rodar atrás de HTTPS.
- Fazer backup periódico do Supabase.
- Usar senha forte no painel e no provedor de hospedagem.

## Reportar falha

Abra uma issue privada ou avise diretamente o mantenedor do projeto.
