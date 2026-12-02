import express from "express";
import cors from "cors";

function validar({ nome, preco, estoque, fone }) {
  const erros = [];
  if (typeof nome !== "string" || nome.trim().length < 2) erros.push("nome deve ter ao menos 2 caracteres");
  if (!Number.isFinite(Number(preco)) || Number(preco) < 0) erros.push("preço inválido");
  if (!Number.isInteger(Number(estoque)) || Number(estoque) < 0) erros.push("estoque deve ser inteiro e não negativo");
  if (typeof fone !== "string" || fone.replace(/\D/g, "").length < 10) erros.push("telefone deve ter DDD");
  if (erros.length) return { erros };
  return { dados: [nome.trim(), Number(Number(preco).toFixed(2)), Number(estoque), fone.trim()] };
}

export const MAX_POR_PEDIDO = 100;

export function validarPedido({ produto_id, quantidade = 1 } = {}) {
  const erros = [];
  if (!Number.isInteger(produto_id) || produto_id < 1) erros.push("produto_id deve ser um inteiro positivo");
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > MAX_POR_PEDIDO) {
    erros.push(`quantidade deve ser um inteiro de 1 a ${MAX_POR_PEDIDO}`);
  }
  if (erros.length) return { erros };
  return { dados: { produtoId: produto_id, quantidade } };
}

// Erro com status HTTP: lançado dentro da transação, faz o rollback e vira a resposta.
class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

// Registra um pedido. A baixa de estoque é uma única instrução condicional:
// o próprio banco só diminui o estoque se ainda houver unidades suficientes.
// Assim, duas compras simultâneas do último item nunca passam as duas, porque
// a segunda encontra a linha já atualizada e não afeta nenhuma linha.
// Baixa e registro do pedido ficam na mesma transação: se o registro falhar,
// a baixa é desfeita.
export async function registrarPedido(db, { produtoId, quantidade }) {
  return db.transacao(async (consultar) => {
    const baixa = await consultar(
      "UPDATE produtos SET estoque = estoque - ? WHERE id = ? AND estoque >= ?",
      [quantidade, produtoId, quantidade],
    );
    if (!baixa.affectedRows) {
      const [existe] = await consultar("SELECT estoque FROM produtos WHERE id = ?", [produtoId]);
      if (!existe) throw new ErroHttp(404, "Produto não encontrado.");
      throw new ErroHttp(409, existe.estoque > 0 ? `Só restam ${existe.estoque} unidades.` : "Produto esgotado.");
    }
    const [p] = await consultar("SELECT nome, preco, estoque FROM produtos WHERE id = ?", [produtoId]);
    const preco = Number(p.preco);
    const total = Math.round(preco * quantidade * 100) / 100;
    const r = await consultar(
      "INSERT INTO pedidos (produto_id, produto_nome, quantidade, preco_unitario, total) VALUES (?, ?, ?, ?, ?)",
      [produtoId, p.nome, quantidade, preco, total],
    );
    return { id: r.insertId, total, estoqueRestante: Number(p.estoque) };
  });
}

export function criarApp(db) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const rota = (fn) => (req, res, next) => fn(req, res).catch(next);

  app.get("/produtos", rota(async (req, res) => {
    res.json(await db.consultar("SELECT id, nome, preco, estoque, fone FROM produtos ORDER BY id DESC"));
  }));

  app.post("/produtos", rota(async (req, res) => {
    const { erros, dados } = validar(req.body);
    if (erros) return res.status(400).json({ erro: erros.join("; ") });
    const r = await db.consultar("INSERT INTO produtos (nome, preco, estoque, fone) VALUES (?, ?, ?, ?)", dados);
    res.status(201).json({ id: r.insertId, mensagem: "Produto cadastrado." });
  }));

  app.put("/produtos/:id", rota(async (req, res) => {
    const { erros, dados } = validar(req.body);
    if (erros) return res.status(400).json({ erro: erros.join("; ") });
    const r = await db.consultar("UPDATE produtos SET nome = ?, preco = ?, estoque = ?, fone = ? WHERE id = ?", [...dados, Number(req.params.id)]);
    if (!r.affectedRows) return res.status(404).json({ erro: "Produto não encontrado." });
    res.json({ mensagem: "Produto atualizado." });
  }));

  app.delete("/produtos/:id", rota(async (req, res) => {
    const r = await db.consultar("DELETE FROM produtos WHERE id = ?", [Number(req.params.id)]);
    if (!r.affectedRows) return res.status(404).json({ erro: "Produto não encontrado." });
    res.json({ mensagem: "Produto excluído." });
  }));

  app.get("/pedidos", rota(async (req, res) => {
    res.json(await db.consultar(
      "SELECT id, produto_id, produto_nome, quantidade, preco_unitario, total, criado_em FROM pedidos ORDER BY id DESC LIMIT 20",
    ));
  }));

  app.post("/pedidos", rota(async (req, res) => {
    const { erros, dados } = validarPedido(req.body);
    if (erros) return res.status(400).json({ erro: erros.join("; ") });
    const pedido = await registrarPedido(db, dados);
    res.status(201).json({ ...pedido, mensagem: `Pedido #${pedido.id} registrado.` });
  }));

  app.use((err, req, res, next) => {
    if (err instanceof ErroHttp) return res.status(err.status).json({ erro: err.message });
    if (err.type === "entity.parse.failed") return res.status(400).json({ erro: "JSON inválido." });
    console.error(err);
    res.status(500).json({ erro: "Erro interno no servidor." });
  });
  return app;
}
