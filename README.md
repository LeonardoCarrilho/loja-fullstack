# 🛒 Loja Full Stack — Cadastro de Produtos

[![Testes](https://github.com/LeonardoCarrilho/loja-fullstack/actions/workflows/ci.yml/badge.svg)](https://github.com/LeonardoCarrilho/loja-fullstack/actions/workflows/ci.yml)

Aplicação **full stack** de cadastro de produtos: front-end em **React** e API REST em **Node.js + Express** com **PostgreSQL ou MySQL**.

🔗 **Ao vivo:** https://loja-fullstack.vercel.app

## Estrutura
```
server/  API REST (Express) — MySQL, PostgreSQL ou SQLite
api/     Entrada da função serverless na Vercel
web/     Front-end (React + Vite + styled-components + react-toastify)
```

## Funcionalidades
- CRUD de produtos (nome, preço, estoque e telefone do fornecedor)
- API REST: `GET/POST /produtos`, `PUT/DELETE /produtos/:id`
- Consultas parametrizadas (protegidas contra SQL injection) e validação no servidor
- Formulário com `useRef`, edição na mesma tela e mensagens de retorno (toasts)
- Tabela responsiva com styled-components
- Testes da API com `node:test` (`cd server && npm test`), inclusive com Postgres em memória

## Banco de dados
Com `DB_HOST` configurado (veja `server/.env.example`), a API usa **MySQL** e cria a tabela `produtos` automaticamente.
Sem configuração, usa o SQLite embutido do Node.js (arquivo `loja.db`) para rodar sem instalar nada.

## Como rodar
```bash
cd server && npm install && npm start     # http://localhost:8800
cd web && npm install && npm run dev   # http://localhost:5173
```
Requer Node.js 22.5 ou mais recente.

## Como testar
```bash
cd server && npm install && npm test
```
Os testes usam SQLite e um Postgres em memória (`pg-mem`), sem precisar de banco instalado. Rodam a cada push no GitHub Actions.

## Variáveis de ambiente
Veja `server/.env.example`: `DATABASE_URL` (Postgres) ou `DB_HOST`, `DB_USER`, `DB_PASSWORD` e `DB_NAME` (MySQL). Sem nenhuma, usa SQLite local.

## Limitações conhecidas
- O estoque é só um campo editável: ainda não há pedidos, então duas compras simultâneas do último item não são tratadas (próxima evolução planejada, com transação no banco).
- A tabela é criada na subida da API, sem migrations versionadas.
- Sem autenticação: qualquer pessoa na demo pode cadastrar, editar e excluir produtos.

Projeto do módulo 37 do curso Full Stack Turbo (TipsCode).

## Deploy na Vercel
O arquivo `vercel.json` e a pasta `api/` fazem o projeto rodar como função serverless na Vercel. Na Vercel, a API usa PostgreSQL pela variável `DATABASE_URL`.
