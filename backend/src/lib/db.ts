import pg from "pg";
import { AsyncLocalStorage } from "node:async_hooks";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL não configurada.");
}

/**
 * Acesso total ao banco. Use somente em cadastro, login, cobrança, painel da
 * plataforma e migração. As telas da vidraçaria usam o `pool` abaixo.
 */
export const adminPool = new Pool({ connectionString: process.env.DATABASE_URL });

/** Papel do banco sem privilégios especiais: só enxerga linhas da vidraçaria ativa. */
export const APP_ROLE = "fx_app";

const tenantStore = new AsyncLocalStorage<string>();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function runAsTenant<T>(tenantId: string, fn: () => T): T {
  if (!UUID.test(tenantId)) throw new Error("Vidraçaria inválida.");
  return tenantStore.run(tenantId, fn);
}

/** Abre a transação já presa à vidraçaria da requisição. Sem vidraçaria, não consulta nada. */
function beginSql() {
  const tenantId = tenantStore.getStore();
  if (!tenantId) throw new Error("Consulta sem vidraçaria identificada.");
  return `BEGIN; SET LOCAL ROLE ${APP_ROLE}; SELECT set_config('app.tenant_id','${tenantId}',true)`;
}

async function query(text: string, params?: any[]): Promise<pg.QueryResult<any>> {
  const begin = beginSql();
  const client = await adminPool.connect();
  let broken: Error | undefined;
  try {
    await client.query(begin);
    const result = await client.query(text, params);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((e: Error) => { broken = e; });
    throw error;
  } finally {
    client.release(broken);
  }
}

async function connect() {
  const begin = beginSql();
  const client = await adminPool.connect();
  let inside = false;
  return {
    async query(text: string, params?: any[]): Promise<pg.QueryResult<any>> {
      const command = text.trim().toUpperCase();
      if (command === "BEGIN") {
        inside = true;
        return (await client.query(begin)) as any;
      }
      if (command === "COMMIT" || command === "ROLLBACK") {
        if (!inside) return { rows: [], rowCount: 0 } as any;
        inside = false;
        return client.query(command);
      }
      if (!inside) throw new Error("Abra a transação com BEGIN antes de consultar.");
      return client.query(text, params);
    },
    release() {
      // Conexão largada no meio de uma transação é descartada, nunca reaproveitada.
      client.release(inside ? new Error("transação aberta") : undefined);
    }
  };
}

/** Banco visto pela vidraçaria da requisição atual. */
export const pool = { query, connect };
