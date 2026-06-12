# Deploy em VPS

Este guia é para subir em VPS com Node.js.

## 1. Instalar Node.js

Use Node 18 ou superior.

```bash
node -v
npm -v
```

## 2. Clonar o repositório

```bash
git clone https://github.com/SEU-USUARIO/api-factory-supabase.git
cd api-factory-supabase
```

## 3. Criar `.env`

```bash
cp .env.production.example .env
nano .env
```

Preencha Supabase, senha admin e domínio.

## 4. Rodar teste

```bash
npm run check
npm test
```

## 5. Rodar com PM2

```bash
npm install -g pm2
pm2 start server.js --name api-factory
pm2 save
pm2 startup
```

## 6. Nginx básico

Exemplo:

```nginx
server {
  server_name seudominio.com;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

Depois configure HTTPS com Certbot.

## 7. Atualizar depois

```bash
git pull
npm run check
npm test
pm2 restart api-factory
```
