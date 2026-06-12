# Colocar no Git e GitHub

Este projeto já está preparado para virar repositório.

## 1. Antes de tudo

Confirme que você NÃO criou um arquivo `.env` com dados reais dentro da pasta que vai commitar.

O arquivo `.env` está no `.gitignore`, então ele não deve subir para o GitHub.

## 2. Abrir a pasta no terminal

```bash
cd api-factory-supabase-github
```

## 3. Iniciar o Git

```bash
git init
```

## 4. Conferir arquivos que vão subir

```bash
git status
```

Se aparecer `.env`, pare e confira o `.gitignore`.

## 5. Primeiro commit

```bash
git add .
git commit -m "feat: initial api factory supabase"
```

## 6. Criar repositório no GitHub

No GitHub, crie um repositório vazio, sem README automático, sem `.gitignore` automático e sem licença automática, porque esse projeto já tem esses arquivos.

Exemplo de nome:

```txt
api-factory-supabase
```

## 7. Conectar com o GitHub

Troque `SEU-USUARIO` pelo seu usuário do GitHub:

```bash
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/api-factory-supabase.git
git push -u origin main
```

## 8. Próximos commits

Depois de alterar algo:

```bash
git status
git add .
git commit -m "fix: ajusta painel de apis"
git push
```

## Comandos úteis

Ver histórico:

```bash
git log --oneline
```

Ver repositório remoto:

```bash
git remote -v
```

Desfazer alteração em arquivo antes do commit:

```bash
git checkout -- caminho/do/arquivo
```

Criar branch:

```bash
git checkout -b feat/nova-funcao
```
