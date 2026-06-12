# Checklist antes de publicar no GitHub

- [ ] Rodei `npm run check`.
- [ ] Rodei `npm test`.
- [ ] Não existe `.env` sendo enviado no `git status`.
- [ ] Troquei senha admin em produção.
- [ ] Configurei `ALLOW_REGISTRATION=false` se o painel for privado.
- [ ] Configurei `CORS_ORIGIN` com domínio real em produção.
- [ ] Rodei `supabase/setup.sql` no Supabase.
- [ ] Testei `/_system/health`.
- [ ] Testei login no painel.
- [ ] Criei pelo menos uma API teste.
