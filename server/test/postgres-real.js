// Apoio aos testes com PostgreSQL real: apaga as tabelas para cada execução
// começar do zero. Use só com um banco de testes (TEST_DATABASE_URL).
import pg from "pg";

export async function limparPostgres(url) {
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  await cliente.query("DROP TABLE IF EXISTS pedidos, produtos, migracoes");
  await cliente.end();
}
