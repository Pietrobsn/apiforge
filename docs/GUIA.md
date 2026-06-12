# Guia rápido

## Ideia do sistema

O painel cria definições de APIs no Supabase. O backend Node lê essas definições e transforma em rotas reais.

Fluxo:

```txt
Painel -> Supabase -> Backend Node -> /api/projeto/rota
```

## Tipos de API

### Resposta fixa

Serve para endpoint simples, status, mock de integração e teste de frontend.

### CRUD completo

Serve para criar uma coleção de dados com listar, criar, buscar, editar e deletar.

## Permissões

- `owner`: controla tudo no projeto.
- `admin`: gerencia equipe e chave.
- `editor`: cria e edita APIs.
- `viewer`: apenas visualiza.

## Rotas especiais

- `/_system/health`: status da instalação.
- `/api/slug/_docs`: documentação Markdown pública do projeto.
- `/api/slug/_openapi.json`: OpenAPI JSON do projeto.
- `/api/slug/rota/_bulk`: importação/limpeza em massa para CRUD.

## Recomendações

- Use API protegida por chave para dados que não podem ficar públicos.
- Use `CORS_ORIGIN` com domínio específico em produção.
- Troque a senha admin padrão no `.env` antes do primeiro start.
