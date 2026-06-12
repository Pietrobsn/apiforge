# API Factory Supabase

Criador de APIs pelo navegador, com painel multiusuário, projetos separados, permissões, chave de API por projeto e dados salvos no Supabase/Postgres.

É útil para criar **mock APIs**, protótipos, CRUDs rápidos e endpoints temporários para testar frontends sem precisar montar um backend completo do zero.

## Recursos

- Login e cadastro.
- Projetos por slug.
- Membros por projeto com permissões: `owner`, `admin`, `editor`, `viewer`.
- API pública ou protegida por chave.
- API de resposta fixa.
- API CRUD completa.
- Edição de APIs pelo painel.
- Testador integrado.
- Documentação Markdown automática.
- OpenAPI automático em `/api/SEU-PROJETO/_openapi.json`.
- Importação/exportação de projeto em JSON.
- Histórico/auditoria.
- Healthcheck em `/_system/health`.
- CORS configurável.
- Supabase/Postgres como banco.
- Sem dependências pagas no código.

## Stack

- Node.js puro.
- HTML, CSS e JavaScript puro no frontend.
- Supabase/Postgres no banco.
- Sem Express, sem build obrigatório e sem framework pesado.

## Começar rápido

```bash
cp .env.example .env
npm start
```

Depois abra:

```txt
http://localhost:3000
```

Antes do primeiro login, rode o SQL em:

```txt
supabase/setup.sql
```

Login inicial padrão:

```txt
E-mail: admin@local.dev
Senha: 123456
```

Mude esses dados no `.env` antes do primeiro start se for usar de verdade.

## Configurar Supabase

1. Crie um projeto no Supabase.
2. Abra `supabase/setup.sql`.
3. Cole no SQL Editor do Supabase e execute.
4. Copie `.env.example` para `.env`.
5. Preencha:

```env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=SUA_SERVICE_ROLE_KEY
```

A chave `service_role` deve ficar somente no backend. Nunca coloque essa chave no frontend ou em repositório público.

## Exemplo de uso

Projeto:

```txt
barber-cloud
```

API criada:

```txt
/clientes
```

Endpoint final:

```txt
/api/barber-cloud/clientes
```

CRUD gerado:

```txt
GET    /api/barber-cloud/clientes
POST   /api/barber-cloud/clientes
GET    /api/barber-cloud/clientes/:id
PUT    /api/barber-cloud/clientes/:id
PATCH  /api/barber-cloud/clientes/:id
DELETE /api/barber-cloud/clientes/:id
POST   /api/barber-cloud/clientes/_bulk
DELETE /api/barber-cloud/clientes/_bulk
```

Criar item:

```bash
curl -X POST http://localhost:3000/api/barber-cloud/clientes \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer SUA_CHAVE" \
  -d '{"nome":"Maria","telefone":"81999990000"}'
```

Listar com busca e paginação:

```txt
/api/barber-cloud/clientes?q=maria&limit=20&offset=0
```

## Scripts

```bash
npm start      # sobe o servidor
npm run dev    # sobe o servidor em modo simples
npm run check  # checa sintaxe dos arquivos principais
npm test       # roda QA automático
npm run qa     # alias do teste
```

## GitHub

Guia pronto em:

```txt
docs/GIT_GITHUB.md
```

Resumo:

```bash
git init
git add .
git commit -m "feat: initial api factory supabase"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/api-factory-supabase.git
git push -u origin main
```

## Deploy

Guia para VPS em:

```txt
docs/DEPLOY_VPS.md
```

Exemplo de `.env` para produção:

```txt
.env.production.example
```

## Segurança

Leia:

```txt
SECURITY.md
```

Pontos principais:

- Não subir `.env`.
- Não expor `SUPABASE_SERVICE_ROLE_KEY`.
- Trocar senha admin.
- Usar `ALLOW_REGISTRATION=false` se o painel for privado.
- Usar `CORS_ORIGIN` com domínio real em produção.

## Licença

MIT.
