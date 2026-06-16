# API Factory Supabase

Painel web para criar APIs, mock APIs e CRUDs rápidos com dados persistidos no Supabase/Postgres.

O projeto tem frontend em HTML/CSS/JavaScript puro e backend em Node.js puro. Ele não é apenas um site estático: o arquivo `server.js` precisa rodar para login, sessões, criação de APIs, CRUDs, exportação e acesso seguro ao Supabase.

## O Que Ele Faz

- Login e cadastro de usuários.
- Projetos separados por slug.
- Membros por projeto com permissões: `owner`, `admin`, `editor`, `viewer`.
- APIs públicas ou protegidas por chave.
- APIs de resposta fixa.
- APIs CRUD completas.
- Testador integrado de endpoints.
- Documentação Markdown automática.
- OpenAPI automático em `/api/SEU-PROJETO/_openapi.json`.
- Extração de dados em JSON, TXT e Excel/CSV.
- Importação/exportação de projeto em JSON.
- Histórico/auditoria.
- Healthcheck em `/_system/health`.
- CORS configurável.

## Stack

- Node.js 18+.
- HTML, CSS e JavaScript puro.
- Supabase/Postgres.
- Sem Express.
- Sem build obrigatório.
- Sem dependências pagas no código.

## Importante Sobre Netlify

Subir este projeto no Netlify como site estático não funciona por completo.

O Netlify serviria apenas os arquivos de frontend, mas este app depende do backend `server.js` para:

- autenticar usuários;
- manter sessões;
- acessar o Supabase com `service_role`;
- criar projetos e APIs;
- executar CRUDs;
- exportar JSON, TXT e CSV.

Para usar Netlify, seria necessário refatorar o backend para Netlify Functions. Do jeito atual, use uma hospedagem que rode Node.js continuamente, como:

- VPS com PM2;
- Render;
- Railway;
- Fly.io;
- DigitalOcean App Platform;
- qualquer servidor Node com variáveis de ambiente.

## Começar Localmente

1. Instale Node.js 18 ou superior.

2. Configure o `.env`:

```bash
cp .env.example .env
```

3. Preencha:

```env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=SUA_SERVICE_ROLE_KEY
ADMIN_EMAIL=admin@local.dev
ADMIN_PASSWORD=123456
```

4. Rode o SQL no Supabase:

```txt
supabase/setup.sql
```

Cole o conteúdo no SQL Editor do Supabase e clique em Run.

5. Inicie o servidor:

```bash
npm start
```

6. Abra:

```txt
http://localhost:3000
```

Login inicial padrão:

```txt
E-mail: admin@local.dev
Senha: 123456
```

Troque esses dados no `.env` antes de publicar.

## Configurar Supabase

No Supabase, você precisa de:

- Project URL;
- `service_role` key;
- SQL de `supabase/setup.sql` rodado.

Exemplo:

```env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=SUA_SERVICE_ROLE_KEY
```

A chave `service_role` deve ficar somente no backend. Nunca coloque essa chave em HTML, JavaScript público, GitHub, Netlify frontend ou prints públicos.

A `anon key`/`publishable key` não substitui a `service_role` neste projeto.

## Verificar Se Está Funcionando

Depois de iniciar o servidor, abra:

```txt
http://localhost:3000/_system/health
```

O esperado é:

```json
{
  "ok": true,
  "configured": true,
  "tables": {
    "af_users": "ok",
    "af_sessions": "ok",
    "af_projects": "ok",
    "af_project_members": "ok",
    "af_apis": "ok",
    "af_collection_items": "ok",
    "af_audit_logs": "ok"
  }
}
```

## Teste Prático Rápido

Use este roteiro para provar que o sistema está funcionando de ponta a ponta.

### 1. Subir o servidor

```bash
npm start
```

Abra:

```txt
http://localhost:3000
```

Entre com:

```txt
admin@local.dev
123456
```

### 2. Criar um projeto

No painel, clique em **+ Novo projeto** e use:

```txt
Nome: Demo Teste
Slug: demo-teste
Descrição: Projeto para validar CRUD e exportação
```

Depois de criar, copie a chave do projeto que aparece na tela. Ela será usada como `SUA_CHAVE_DO_PROJETO`.

### 3. Criar uma API CRUD

Na aba **APIs**, preencha:

```txt
Nome: Clientes
Rota: /clientes
Tipo: CRUD completo
Acesso: Protegida por chave
Itens iniciais:
[
  {
    "nome": "Maria",
    "telefone": "81999990000",
    "ativo": true
  }
]
```

Clique em **Criar API**.

### 4. Testar pelo painel

Vá para a aba **Testador** e use:

```txt
Método: GET
URL: /api/demo-teste/clientes
API Key: SUA_CHAVE_DO_PROJETO
```

O retorno esperado deve ter `"ok": true` e uma lista em `"data"`.

### 5. Testar pelo terminal

Listar clientes:

```bash
curl http://localhost:3000/api/demo-teste/clientes \
  -H "Authorization: Bearer SUA_CHAVE_DO_PROJETO"
```

Criar cliente:

```bash
curl -X POST http://localhost:3000/api/demo-teste/clientes \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer SUA_CHAVE_DO_PROJETO" \
  -d '{"nome":"João","telefone":"81988887777","ativo":true}'
```

Buscar com filtro:

```bash
curl "http://localhost:3000/api/demo-teste/clientes?q=joao" \
  -H "Authorization: Bearer SUA_CHAVE_DO_PROJETO"
```

### 6. Testar exportação

No painel, vá para **Docs / Exportar** e baixe:

- **Excel / CSV** para abrir no Excel;
- **JSON** para backup/importação;
- **TXT** para relatório legível.

Também dá para baixar pelas URLs do backend, trocando `PROJECT_ID` pelo ID real do projeto:

```txt
http://localhost:3000/_app/projects/PROJECT_ID/export?format=csv
http://localhost:3000/_app/projects/PROJECT_ID/export?format=json
http://localhost:3000/_app/projects/PROJECT_ID/export?format=txt
```

Se esse roteiro passar, o app está pronto para uso local ou deploy em servidor Node.

## Exemplo De Uso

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
  -H "Authorization: Bearer SUA_CHAVE_DO_PROJETO" \
  -d '{"nome":"Maria","telefone":"81999990000"}'
```

Listar com busca e paginação:

```txt
/api/barber-cloud/clientes?q=maria&limit=20&offset=0
```

## Exportação De Dados

Pelo painel, na aba **Docs / Exportar**, você pode baixar os dados em:

- Excel/CSV;
- JSON;
- TXT.

Também é possível chamar direto:

```txt
/_app/projects/PROJECT_ID/export?format=csv
/_app/projects/PROJECT_ID/export?format=json
/_app/projects/PROJECT_ID/export?format=txt
```

O JSON também serve para importar/restaurar projetos pelo painel.

## Deploy Recomendado

Para produção simples, use VPS com PM2:

```bash
cp .env.production.example .env
npm run check
npm test
pm2 start server.js --name api-factory
pm2 save
```

Coloque um Nginx na frente apontando para:

```txt
http://127.0.0.1:3000
```

Guia completo:

```txt
docs/DEPLOY_VPS.md
```

## Variáveis De Ambiente

Principais:

```env
PORT=3000
HOST=0.0.0.0
APP_BASE_URL=http://localhost:3000
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_SERVICE_ROLE_KEY=SUA_SERVICE_ROLE_KEY
ADMIN_EMAIL=admin@local.dev
ADMIN_PASSWORD=123456
ALLOW_REGISTRATION=true
SESSION_DAYS=7
ENABLE_CORS=true
CORS_ORIGIN=*
```

Em produção, recomendações:

- use senha forte em `ADMIN_PASSWORD`;
- use `ALLOW_REGISTRATION=false` se o painel for privado;
- use `CORS_ORIGIN=https://seudominio.com`;
- nunca suba `.env` para o GitHub.

## Scripts

```bash
npm start      # sobe o servidor
npm run dev    # sobe o servidor em modo simples
npm run check  # checa sintaxe dos arquivos principais
npm test       # roda QA automático
npm run qa     # alias do teste
```

## Checklist Para Publicar

- [ ] SQL de `supabase/setup.sql` rodado.
- [ ] `.env` criado no servidor.
- [ ] `SUPABASE_URL` preenchido.
- [ ] `SUPABASE_SERVICE_ROLE_KEY` preenchido.
- [ ] `ADMIN_PASSWORD` trocado.
- [ ] `ALLOW_REGISTRATION=false` se o painel for privado.
- [ ] `CORS_ORIGIN` configurado com o domínio real.
- [ ] `/_system/health` retornando `"ok": true`.
- [ ] `.env` fora do GitHub.

## Segurança

Leia também:

```txt
SECURITY.md
```

Pontos principais:

- Não subir `.env`.
- Não expor `SUPABASE_SERVICE_ROLE_KEY`.
- Não usar `anon key` no lugar da `service_role`.
- Trocar senha admin.
- Rodar atrás de HTTPS em produção.

## Licença

MIT.
