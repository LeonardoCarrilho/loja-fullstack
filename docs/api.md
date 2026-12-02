# API da Loja

Base local: `http://localhost:8800`. Na Vercel: `https://loja-fullstack.vercel.app/api`.
Corpo e respostas em JSON. Erros sempre no formato `{ "erro": "mensagem" }`.

## Produtos

| Método | Caminho | Corpo | Respostas |
|---|---|---|---|
| GET | `/produtos` | — | 200: lista de produtos |
| POST | `/produtos` | `{ nome, preco, estoque, fone }` | 201 `{ id, mensagem }`; 400 |
| PUT | `/produtos/:id` | `{ nome, preco, estoque, fone }` | 200; 400; 404 |
| DELETE | `/produtos/:id` | — | 200; 404 |

Regras: `nome` com 2+ caracteres, `preco` ≥ 0, `estoque` inteiro ≥ 0, `fone` com DDD (10+ dígitos).

## Pedidos

### POST `/pedidos`
Compra um produto e baixa o estoque.

```json
{ "produto_id": 3, "quantidade": 2 }
```
`quantidade` é opcional (padrão 1) e vai de 1 a 100.

| Status | Quando | Corpo |
|---|---|---|
| 201 | Pedido registrado | `{ id, total, estoqueRestante, mensagem }` |
| 400 | Dados inválidos ou JSON malformado | `{ erro }` |
| 404 | Produto não existe | `{ erro: "Produto não encontrado." }` |
| 409 | Estoque insuficiente | `{ erro: "Produto esgotado." }` ou `{ erro: "Só restam N unidades." }` |

Garantias:
- **Sem venda além do estoque**, mesmo com pedidos simultâneos: a baixa é um único `UPDATE ... SET estoque = estoque - ? WHERE id = ? AND estoque >= ?`. Quem chega depois não encontra unidades e recebe 409.
- **Tudo ou nada**: baixa de estoque e registro do pedido ficam na mesma transação. Se o registro falhar, o estoque volta ao que era.
- O preço e o nome do produto são copiados para o pedido no momento da compra.

### GET `/pedidos`
Últimos 20 pedidos, do mais recente para o mais antigo:
`[{ id, produto_id, produto_nome, quantidade, preco_unitario, total, criado_em }]`.
Se o produto for excluído, o pedido continua no histórico.
