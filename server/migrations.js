// Migrations versionadas: cada item é aplicado uma única vez, em ordem, e fica
// registrado na tabela `migracoes`. Para mudar o banco, acrescente um item novo
// no fim da lista; nunca altere um item que já foi aplicado.

export const MIGRACOES = [
  {
    id: 1,
    descricao: "cria a tabela de produtos",
    sql: {
      postgres: `CREATE TABLE IF NOT EXISTS produtos (
        id SERIAL PRIMARY KEY, nome VARCHAR(100) NOT NULL, preco NUMERIC(10,2) NOT NULL,
        estoque INTEGER NOT NULL DEFAULT 0, fone VARCHAR(20) NOT NULL)`,
      mysql: `CREATE TABLE IF NOT EXISTS produtos (
        id INT AUTO_INCREMENT PRIMARY KEY, nome VARCHAR(100) NOT NULL, preco DECIMAL(10,2) NOT NULL,
        estoque INT NOT NULL DEFAULT 0, fone VARCHAR(20) NOT NULL)`,
      sqlite: `CREATE TABLE IF NOT EXISTS produtos (
        id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, preco REAL NOT NULL,
        estoque INTEGER NOT NULL DEFAULT 0, fone TEXT NOT NULL)`,
    },
  },
  {
    id: 2,
    descricao: "cria a tabela de pedidos",
    // O nome do produto é copiado para o pedido: o histórico continua legível
    // mesmo que o produto seja excluído depois (produto_id vira NULL).
    sql: {
      postgres: `CREATE TABLE IF NOT EXISTS pedidos (
        id SERIAL PRIMARY KEY,
        produto_id INTEGER REFERENCES produtos(id) ON DELETE SET NULL,
        produto_nome VARCHAR(100) NOT NULL,
        quantidade INTEGER NOT NULL CHECK (quantidade > 0),
        preco_unitario NUMERIC(10,2) NOT NULL,
        total NUMERIC(10,2) NOT NULL,
        criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      mysql: `CREATE TABLE IF NOT EXISTS pedidos (
        id INT AUTO_INCREMENT PRIMARY KEY,
        produto_id INT NULL,
        produto_nome VARCHAR(100) NOT NULL,
        quantidade INT NOT NULL CHECK (quantidade > 0),
        preco_unitario DECIMAL(10,2) NOT NULL,
        total DECIMAL(10,2) NOT NULL,
        criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (produto_id) REFERENCES produtos(id) ON DELETE SET NULL)`,
      sqlite: `CREATE TABLE IF NOT EXISTS pedidos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        produto_id INTEGER REFERENCES produtos(id) ON DELETE SET NULL,
        produto_nome TEXT NOT NULL,
        quantidade INTEGER NOT NULL CHECK (quantidade > 0),
        preco_unitario REAL NOT NULL,
        total REAL NOT NULL,
        criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    },
  },
];

const CONTROLE = `CREATE TABLE IF NOT EXISTS migracoes (
  id INTEGER PRIMARY KEY, descricao VARCHAR(200) NOT NULL)`;

// Aplica as migrations pendentes. Cada uma roda numa transação junto com o seu
// registro em `migracoes`: ou as duas coisas acontecem, ou nenhuma.
export async function migrar(db, lista = MIGRACOES) {
  await db.consultar(CONTROLE);
  await db.transacao(async (consultar) => {
    // Na Vercel, várias instâncias podem subir ao mesmo tempo: a trava faz com
    // que só uma aplique as migrations e as outras esperem.
    if (db.tipo === "postgres") await consultar("SELECT pg_advisory_xact_lock(4242)");
    const feitas = new Set((await consultar("SELECT id FROM migracoes")).map((m) => Number(m.id)));
    for (const m of lista) {
      if (feitas.has(m.id)) continue;
      await consultar(m.sql[db.tipo]);
      await consultar("INSERT INTO migracoes (id, descricao) VALUES (?, ?)", [m.id, m.descricao]);
    }
  });
}
