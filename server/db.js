// Conexão com o banco. Todas as opções expõem a mesma interface:
//   consultar(sql, parametros) -> linhas (SELECT) ou { insertId, affectedRows }
//   transacao(async (consultar) => ...) -> tudo dentro dela é confirmado junto
//     ou desfeito junto, se alguma etapa lançar erro
// - DATABASE_URL/POSTGRES_URL: PostgreSQL (usado na Vercel)
// - DB_HOST: MySQL (como no curso)
// - nenhuma: SQLite embutido do Node (demonstração local)
// A estrutura das tabelas vem das migrations (migrations.js).

import { migrar } from "./migrations.js";

const ehSelect = (sql) => /^\s*select/i.test(sql);

// Colunas NUMERIC chegam do Postgres como texto; convertidas para número.
const NUMERICAS = ["preco", "preco_unitario", "total"];
const converter = (linha) => {
  const l = { ...linha };
  for (const c of NUMERICAS) if (c in l) l[c] = Number(l[c]);
  return l;
};

// Converte "?" para "$1, $2..." (sintaxe do PostgreSQL).
export const paraPostgres = (sql) => {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
};

// Funciona com o pool (consultas avulsas) ou com um cliente (dentro de transação).
export function adaptadorPostgres(cliente) {
  return async (sql, params = []) => {
    let texto = paraPostgres(sql);
    const insercao = /^\s*insert/i.test(texto);
    if (insercao) texto += " RETURNING id";
    const r = await cliente.query(texto, params);
    if (ehSelect(sql)) return r.rows.map(converter);
    return { insertId: insercao ? r.rows[0].id : undefined, affectedRows: r.rowCount };
  };
}

function bancoPostgres(pool) {
  return {
    tipo: "postgres",
    consultar: adaptadorPostgres(pool),
    // Cada transação usa uma conexão exclusiva do pool.
    transacao: async (fn) => {
      const cliente = await pool.connect();
      try {
        await cliente.query("BEGIN");
        const resultado = await fn(adaptadorPostgres(cliente));
        await cliente.query("COMMIT");
        return resultado;
      } catch (err) {
        await cliente.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        cliente.release();
      }
    },
    fechar: () => pool.end(),
  };
}

function bancoMysql(pool) {
  const adaptar = (conexao) => async (sql, params = []) => (await conexao.query(sql, params))[0];
  return {
    tipo: "mysql",
    consultar: adaptar(pool),
    transacao: async (fn) => {
      const conexao = await pool.getConnection();
      try {
        await conexao.beginTransaction();
        const resultado = await fn(adaptar(conexao));
        await conexao.commit();
        return resultado;
      } catch (err) {
        await conexao.rollback().catch(() => {});
        throw err;
      } finally {
        conexao.release();
      }
    },
    fechar: () => pool.end(),
  };
}

function bancoSqlite(db) {
  const executar = async (sql, params = []) => {
    const stmt = db.prepare(sql);
    if (ehSelect(sql)) return stmt.all(...params);
    const r = stmt.run(...params);
    return { insertId: Number(r.lastInsertRowid), affectedRows: r.changes };
  };
  // O SQLite tem uma única conexão: uma fila garante que uma transação termine
  // antes de outra operação começar, para que nada se misture com ela.
  let fila = Promise.resolve();
  const naVez = (fn) => {
    const vez = fila.then(fn);
    fila = vez.catch(() => {});
    return vez;
  };
  return {
    tipo: "sqlite",
    consultar: (sql, params) => naVez(() => executar(sql, params)),
    transacao: (fn) =>
      naVez(async () => {
        db.exec("BEGIN IMMEDIATE");
        try {
          const resultado = await fn(executar);
          db.exec("COMMIT");
          return resultado;
        } catch (err) {
          db.exec("ROLLBACK");
          throw err;
        }
      }),
    fechar: () => db.close(),
  };
}

export async function conectar(env = process.env) {
  let banco;
  const urlPostgres = env.DATABASE_URL || env.POSTGRES_URL;
  if (urlPostgres) {
    const { default: pg } = await import("pg");
    // Reaproveita o pool entre execuções da função serverless.
    globalThis.__lojaPools ??= new Map();
    if (!globalThis.__lojaPools.has(urlPostgres)) {
      globalThis.__lojaPools.set(urlPostgres, new pg.Pool({ connectionString: urlPostgres, max: 3 }));
    }
    const pool = globalThis.__lojaPools.get(urlPostgres);
    banco = bancoPostgres(pool);
    banco.fechar = () => (globalThis.__lojaPools.delete(urlPostgres), pool.end());
  } else if (env.DB_HOST) {
    const mysql = await import("mysql2/promise");
    banco = bancoMysql(mysql.createPool({
      host: env.DB_HOST,
      port: Number(env.DB_PORT || 3306),
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      database: env.DB_NAME || "loja",
      decimalNumbers: true,
    }));
  } else {
    const { DatabaseSync } = await import("node:sqlite");
    banco = bancoSqlite(new DatabaseSync(env.SQLITE_FILE || ":memory:"));
  }
  await migrar(banco);
  return banco;
}
