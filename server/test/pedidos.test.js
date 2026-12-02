// Pedidos: baixa de estoque, compras simultâneas e transação.
// Roda sempre com SQLite em memória e, se TEST_DATABASE_URL estiver definida,
// também com um PostgreSQL real (no GitHub Actions e no docker compose).
import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { conectar } from "../db.js";
import { criarApp, registrarPedido } from "../app.js";
import { limparPostgres } from "./postgres-real.js";

const bancos = [["SQLite", () => conectar({})]];
if (process.env.TEST_DATABASE_URL) {
  bancos.push(["PostgreSQL", async () => {
    await limparPostgres(process.env.TEST_DATABASE_URL);
    return conectar({ DATABASE_URL: process.env.TEST_DATABASE_URL });
  }]);
}

for (const [nome, abrir] of bancos) {
  describe(`pedidos (${nome})`, () => {
    let db, servidor, base;

    before(async () => {
      db = await abrir();
      await new Promise((ok) => (servidor = criarApp(db).listen(0, ok)));
      base = `http://127.0.0.1:${servidor.address().port}`;
    });
    after(async () => {
      servidor.close();
      await db.fechar();
    });

    const pedir = async (metodo, caminho, corpo) => {
      const r = await fetch(base + caminho, {
        method: metodo,
        headers: { "Content-Type": "application/json" },
        body: corpo && JSON.stringify(corpo),
      });
      return { status: r.status, json: await r.json() };
    };
    const cadastrar = async (estoque, preco = 10) =>
      (await pedir("POST", "/produtos", { nome: "Fone sem fio", preco, estoque, fone: "(11) 99999-0000" })).json.id;
    const estoqueDe = async (id) => (await pedir("GET", "/produtos")).json.find((p) => p.id === id).estoque;
    const pedidosDe = async (id) => (await pedir("GET", "/pedidos")).json.filter((p) => p.produto_id === id);

    test("compra baixa o estoque e registra o pedido com o preço da hora", async () => {
      const id = await cadastrar(5, 19.9);
      const r = await pedir("POST", "/pedidos", { produto_id: id, quantidade: 2 });
      assert.equal(r.status, 201);
      assert.equal(r.json.total, 39.8);
      assert.equal(r.json.estoqueRestante, 3);
      assert.equal(await estoqueDe(id), 3);
      const [pedido] = await pedidosDe(id);
      assert.equal(pedido.quantidade, 2);
      assert.equal(pedido.preco_unitario, 19.9);
      assert.equal(pedido.produto_nome, "Fone sem fio");
    });

    test("recusa quando não há estoque suficiente, sem mexer no estoque", async () => {
      const id = await cadastrar(1);
      const demais = await pedir("POST", "/pedidos", { produto_id: id, quantidade: 2 });
      assert.equal(demais.status, 409);
      assert.match(demais.json.erro, /Só restam 1/);
      assert.equal((await pedir("POST", "/pedidos", { produto_id: id })).status, 201);
      const esgotado = await pedir("POST", "/pedidos", { produto_id: id });
      assert.equal(esgotado.status, 409);
      assert.match(esgotado.json.erro, /esgotado/);
      assert.equal(await estoqueDe(id), 0);
    });

    test("valida o pedido e responde 404 para produto inexistente", async () => {
      assert.equal((await pedir("POST", "/pedidos", { produto_id: "1" })).status, 400);
      assert.equal((await pedir("POST", "/pedidos", { produto_id: 1, quantidade: 0 })).status, 400);
      assert.equal((await pedir("POST", "/pedidos", { produto_id: 1, quantidade: 1.5 })).status, 400);
      assert.equal((await pedir("POST", "/pedidos", { produto_id: 999999 })).status, 404);
    });

    test("duas compras simultâneas do último item: só uma passa", async () => {
      const id = await cadastrar(1);
      const respostas = await Promise.all([
        pedir("POST", "/pedidos", { produto_id: id }),
        pedir("POST", "/pedidos", { produto_id: id }),
      ]);
      assert.deepEqual(respostas.map((r) => r.status).sort(), [201, 409]);
      assert.equal(await estoqueDe(id), 0);
      assert.equal((await pedidosDe(id)).length, 1);
    });

    test("vinte compras simultâneas com 3 unidades: exatamente 3 vendas", async () => {
      const id = await cadastrar(3);
      const respostas = await Promise.all(
        Array.from({ length: 20 }, () => pedir("POST", "/pedidos", { produto_id: id })),
      );
      assert.equal(respostas.filter((r) => r.status === 201).length, 3);
      assert.equal(respostas.filter((r) => r.status === 409).length, 17);
      assert.equal(await estoqueDe(id), 0);
      assert.equal((await pedidosDe(id)).length, 3);
    });

    test("se o registro do pedido falha, a baixa de estoque é desfeita", async () => {
      const id = await cadastrar(5);
      // Banco que falha exatamente ao gravar o pedido, depois da baixa de estoque.
      const comFalha = {
        ...db,
        transacao: (fn) => db.transacao((consultar) => fn((sql, params) => {
          if (/^\s*INSERT INTO pedidos/i.test(sql)) throw new Error("falha simulada ao gravar o pedido");
          return consultar(sql, params);
        })),
      };
      await assert.rejects(registrarPedido(comFalha, { produtoId: id, quantidade: 2 }), /falha simulada/);
      assert.equal(await estoqueDe(id), 5);
      assert.equal((await pedidosDe(id)).length, 0);
    });

    test("excluir o produto mantém o histórico de pedidos", async () => {
      const id = await cadastrar(2);
      await pedir("POST", "/pedidos", { produto_id: id });
      assert.equal((await pedir("DELETE", `/produtos/${id}`)).status, 200);
      const pedidos = (await pedir("GET", "/pedidos")).json;
      assert.ok(pedidos.some((p) => p.produto_nome === "Fone sem fio"));
    });
  });
}
