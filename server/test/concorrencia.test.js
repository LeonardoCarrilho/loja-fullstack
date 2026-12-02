// Demonstra, num PostgreSQL real, por que a baixa de estoque precisa ser
// atômica. Os dois pedidos são sincronizados para que ambos leiam o estoque
// antes de qualquer um gravar: é o pior caso de duas compras simultâneas,
// reproduzido sempre, sem depender da sorte.
// Só roda com TEST_DATABASE_URL (GitHub Actions ou docker compose).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { conectar } from "../db.js";
import { registrarPedido } from "../app.js";
import { limparPostgres } from "./postgres-real.js";

const url = process.env.TEST_DATABASE_URL;
const opcoes = { skip: url ? false : "defina TEST_DATABASE_URL para rodar com PostgreSQL" };
let db;

before(async () => {
  if (!url) return;
  await limparPostgres(url);
  db = await conectar({ DATABASE_URL: url });
});
after(async () => db && (await db.fechar()));

// Os dois chegam e esperam um pelo outro antes de seguir.
function barreira(total) {
  let chegaram = 0, liberar;
  const todos = new Promise((ok) => (liberar = ok));
  return () => (++chegaram === total && liberar(), todos);
}

const cadastrar = async (estoque) =>
  (await db.consultar("INSERT INTO produtos (nome, preco, estoque, fone) VALUES (?, ?, ?, ?)", ["Celular", 3000, estoque, "11999990000"])).insertId;
const estoqueDe = async (id) => (await db.consultar("SELECT estoque FROM produtos WHERE id = ?", [id]))[0].estoque;
const vendas = async (id) => (await db.consultar("SELECT id FROM pedidos WHERE produto_id = ?", [id])).length;

// Versão ingênua, só para comparação: lê o estoque, decide no código e grava o
// valor calculado. Cada leitura isolada está certa; juntas, vendem o que não existe.
async function pedidoIngenuo(id, depoisDeLer) {
  return db.transacao(async (consultar) => {
    const [p] = await consultar("SELECT estoque FROM produtos WHERE id = ?", [id]);
    await depoisDeLer();
    if (p.estoque < 1) return false;
    await consultar("UPDATE produtos SET estoque = ? WHERE id = ?", [p.estoque - 1, id]);
    await consultar("INSERT INTO pedidos (produto_id, produto_nome, quantidade, preco_unitario, total) VALUES (?, 'Celular', 1, 3000, 3000)", [id]);
    return true;
  });
}

test("versão ingênua (ler e depois gravar) vende o último celular duas vezes", opcoes, async () => {
  const id = await cadastrar(1);
  const esperar = barreira(2);
  const resultado = await Promise.all([pedidoIngenuo(id, esperar), pedidoIngenuo(id, esperar)]);
  assert.deepEqual(resultado, [true, true]); // as duas acharam que podiam vender
  assert.equal(await vendas(id), 2); // dois pedidos para um único celular
  assert.equal(await estoqueDe(id), 0); // e o estoque nem mostra o problema
});

test("baixa atômica do registrarPedido vende o último celular uma vez só", opcoes, async () => {
  const id = await cadastrar(1);
  const resultado = await Promise.allSettled([
    registrarPedido(db, { produtoId: id, quantidade: 1 }),
    registrarPedido(db, { produtoId: id, quantidade: 1 }),
  ]);
  assert.deepEqual(resultado.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(resultado.find((r) => r.status === "rejected").reason.status, 409);
  assert.equal(await vendas(id), 1);
  assert.equal(await estoqueDe(id), 0);
});
