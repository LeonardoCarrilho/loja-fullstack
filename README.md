# 🛒 Loja Full Stack — Produtos, estoque e pedidos

[![Testes](https://github.com/LeonardoCarrilho/loja-fullstack/actions/workflows/ci.yml/badge.svg)](https://github.com/LeonardoCarrilho/loja-fullstack/actions/workflows/ci.yml)

Cadastro de produtos com compra e baixa de estoque: front-end em **React** e API REST em **Node.js + Express** com **PostgreSQL** (também roda com MySQL ou SQLite).

🔗 **Ao vivo:** https://loja-fullstack.vercel.app

## O problema que este projeto resolve
Só existe **um** celular em estoque e duas pessoas clicam em "Comprar" ao mesmo tempo. Se o código lê o estoque, vê "1" e só depois grava, as duas compras leem "1" antes de qualquer uma gravar, e a loja vende um celular que não tem. Não aparece erro nenhum: o código, a API e o banco funcionam, mas o resultado está errado.

Como a Loja evita isso:
1. **Baixa atômica no banco.** O estoque diminui numa única instrução condicional:
   ```sql
   UPDATE produtos SET estoque = estoque - $1 WHERE id = $2 AND estoque >= $1
   ```
   O banco trava a linha durante a atualização. A segunda compra espera, encontra o estoque já em 0, não atualiza nenhuma linha e recebe **409 – Produto esgotado**.
2. **Transação.** A baixa de estoque e o registro do pedido acontecem juntos ou não acontecem. Se o pedido não puder ser gravado, o estoque volta ao que era, e nunca sai produto sem pedido.

Os testes comprovam os dois pontos num **PostgreSQL real** (veja [`server/test/concorrencia.test.js`](server/test/concorrencia.test.js)). Um teste reproduz a versão ingênua, que lê e depois grava, e mostra que ela vende o último celular duas vezes. O outro mostra que a versão da Loja vende uma vez só.

## Funcionalidades
- CRUD de produtos (nome, preço, estoque e telefone do fornecedor)
- Compra com baixa de estoque segura (`POST /pedidos`) e histórico de pedidos (`GET /pedidos`)
- Migrations versionadas ([`server/migrations.js`](server/migrations.js)), aplicadas uma única vez e registradas na tabela `migracoes`
- Validação no servidor e consultas parametrizadas (protegidas contra SQL injection)
- Front-end com vitrine de etiquetas, botão "Comprar"/"Esgotado" e mensagens de retorno

Documentação da API: [`docs/api.md`](docs/api.md).

## Estrutura
```
server/          API REST (Express), banco e migrations
server/test/     testes (node:test)
api/             entrada da função serverless na Vercel
web/             front-end (React + Vite + styled-components)
docs/api.md      documentação da API
docker-compose.yml  PostgreSQL + API para rodar sem configurar nada
```

## Como rodar
Com Docker (PostgreSQL incluído):
```bash
docker compose up                # API em http://localhost:8800
cd web && npm install && npm run dev   # http://localhost:5173
```
Sem Docker (SQLite embutido, arquivo `server/loja.db`):
```bash
cd server && npm install && npm start  # http://localhost:8800
cd web && npm install && npm run dev
```
Requer Node.js 22.5 ou mais recente.

## Como testar
```bash
cd server && npm install && npm test
```
Sem configuração, os testes rodam com SQLite e com um Postgres em memória (`pg-mem`), e os testes de concorrência ficam como "pulados". Para rodar tudo com PostgreSQL real:
```bash
docker compose run --rm testes
```
No GitHub Actions, os testes rodam a cada push com um PostgreSQL 16 de verdade.

O que está coberto: CRUD, validação, SQL injection, compra com sucesso, estoque insuficiente, 20 compras simultâneas com 3 unidades (exatamente 3 vendas), rollback quando o pedido falha, histórico mantido após excluir o produto e a comparação com a versão ingênua.

## Variáveis de ambiente
Veja `server/.env.example`:
- `DATABASE_URL`: PostgreSQL (usado na Vercel, com Neon)
- `DB_HOST`, `DB_USER`, `DB_PASSWORD` e `DB_NAME`: MySQL
- nenhuma: SQLite local
- `TEST_DATABASE_URL`: só para testes com PostgreSQL real. Os testes **apagam as tabelas** desse banco.

## Limitações conhecidas
- Compra de um produto por vez; não há carrinho com vários itens.
- Não há pagamento: o pedido é registrado direto, sem etapa de confirmação.
- Sem autenticação: qualquer pessoa na demo pode cadastrar, editar, excluir e comprar.
- Editar um produto define o estoque pelo valor do formulário. Se alguém comprar enquanto o formulário está aberto, salvar sobrescreve essa baixa. O correto seria entrada e saída de estoque como movimentações, não como edição.
- Não há migrations "para trás" (rollback de esquema); para desfazer uma mudança, cria-se uma migration nova.

Projeto do módulo 37 do curso Full Stack Turbo (TipsCode), ampliado com pedidos, concorrência e transações.

## Deploy na Vercel
O arquivo `vercel.json` e a pasta `api/` fazem o projeto rodar como função serverless na Vercel. A API usa PostgreSQL (Neon) pela variável `DATABASE_URL`, e as migrations pendentes são aplicadas na primeira requisição.
