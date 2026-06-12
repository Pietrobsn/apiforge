# Contribuindo

Obrigado por querer melhorar o API Factory.

## Fluxo recomendado

1. Crie uma branch:

```bash
git checkout -b feat/minha-melhoria
```

2. Rode os testes antes de commitar:

```bash
npm run check
npm test
```

3. Faça commits pequenos e claros:

```bash
git commit -m "feat: adiciona importação de projeto"
```

## Padrão simples de commits

- `feat:` recurso novo
- `fix:` correção de bug
- `docs:` documentação
- `style:` visual/CSS
- `refactor:` melhoria interna sem mudar comportamento
- `test:` testes/QA
- `chore:` configuração/manutenção

## Segurança

Nunca envie `.env`, `SUPABASE_SERVICE_ROLE_KEY`, senhas reais ou dados privados para o GitHub.
