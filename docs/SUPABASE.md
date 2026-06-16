# Configurar Supabase

## 1. Criar projeto

Crie um projeto no Supabase e aguarde o banco ficar ativo.

## 2. Rodar SQL

Abra:

```txt
supabase/setup.sql
```

Cole tudo no SQL Editor do Supabase e clique em Run.

## 3. Copiar dados do projeto

No Supabase, pegue:

- Project URL
- `service_role` key

Coloque no `.env` local:

```env
SUPABASE_URL=https://lsrdtgkmhydcstsvsrzr.supabase.co
SUPABASE_SERVICE_ROLE_KEY=SUA_SERVICE_ROLE_KEY
```

Se voce veio de um projeto com config no navegador parecida com:

```js
window.PIZZARIA_SUPABASE = {
  url: "https://lsrdtgkmhydcstsvsrzr.supabase.co",
  anonKey: "sb_publishable_...",
};
```

use somente a `url` neste projeto. A `anonKey` e segura para frontend, mas este app acessa o banco pelo backend Node e precisa da chave `service_role` no `.env`.

## 4. Importante

A `service_role` ignora as políticas de RLS e deve ficar somente no backend.

Nunca coloque essa chave em:

- HTML
- JavaScript do navegador
- GitHub público
- Netlify frontend
- prints públicos

## 5. Testar conexão

Rode:

```bash
npm start
```

Abra:

```txt
http://localhost:3000/_system/health
```

Se estiver certo, o healthcheck vai mostrar Supabase configurado e tabelas acessíveis.
