import type pg from "pg";
import { adminPool, APP_ROLE } from "./db.js";

/**
 * Transforma o FX em sistema para várias vidraçarias. Roda sozinha na primeira
 * requisição depois da publicação, uma única vez, dentro de uma transação:
 * se algo falhar, nada muda no banco.
 *
 * Cada tabela ganha tenant_id (a vidraçaria dona da linha) e uma regra do
 * próprio PostgreSQL (RLS) que esconde as linhas das outras vidraçarias.
 */
const TENANT = "NULLIF(current_setting('app.tenant_id',true),'')::uuid";

/** Tabelas iguais para todos: o app lê, mas não altera. */
const SHARED = ["kanban_transition_rules", "work_checklist_template_items"];
/** Tabelas da plataforma: o app da vidraçaria não acessa. */
const PLATFORM = ["companies", "saas_plans", "fx_migrations"];

const q = (name: string) => `"${name.replace(/"/g, '""')}"`;

async function up(c: pg.PoolClient) {
  await c.query(`
    CREATE TABLE IF NOT EXISTS saas_plans (
      id VARCHAR(40) PRIMARY KEY,
      name VARCHAR(80) NOT NULL,
      description TEXT,
      price_cents INTEGER CHECK (price_cents IS NULL OR price_cents >= 100),
      max_users INTEGER CHECK (max_users IS NULL OR max_users > 0),
      max_projects INTEGER CHECK (max_projects IS NULL OR max_projects > 0),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      position INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO saas_plans(id,name,description,max_users,max_projects,position) VALUES
      ('essencial','Essencial','Para a vidraçaria que está começando a se organizar.',3,20,10),
      ('pro','Pro','Para quem toca várias obras ao mesmo tempo com equipe.',10,150,20),
      ('enterprise','Enterprise','Sem limite de pessoas nem de projetos.',NULL,NULL,30)
    ON CONFLICT (id) DO NOTHING;

    CREATE TABLE IF NOT EXISTS companies (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name VARCHAR(160) NOT NULL,
      document VARCHAR(30),
      phone VARCHAR(40),
      plan_id VARCHAR(40) NOT NULL DEFAULT 'pro' REFERENCES saas_plans(id),
      status VARCHAR(20) NOT NULL DEFAULT 'trial'
        CHECK (status IN ('trial','active','past_due','blocked','canceled')),
      trial_ends_at TIMESTAMPTZ,
      period_ends_at TIMESTAMPTZ,
      cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
      stripe_customer_id TEXT,
      stripe_subscription_id TEXT,
      stripe_checkout_id TEXT,
      billing_checked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // O que já existe no banco vira a primeira vidraçaria, liberada e sem cobrança.
  const used = await c.query(
    `SELECT EXISTS(SELECT 1 FROM users) OR EXISTS(SELECT 1 FROM clients) OR EXISTS(SELECT 1 FROM works)
         OR EXISTS(SELECT 1 FROM products) OR EXISTS(SELECT 1 FROM suppliers) AS yes`);
  let first: string | null = null;
  if (used.rows[0].yes) {
    const r = await c.query(
      "INSERT INTO companies(name,plan_id,status) VALUES('Minha vidraçaria','enterprise','active') RETURNING id");
    first = r.rows[0].id;
  }

  // Várias telas já usavam esta coluna, que nunca tinha sido criada.
  await c.query("ALTER TABLE works ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()");

  const tables: string[] = (await c.query(
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname=current_schema() AND c.relkind='r' AND NOT (c.relname = ANY($1))
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid=c.oid AND d.deptype='e')
     ORDER BY c.relname`, [[...SHARED, ...PLATFORM]])).rows.map((r: any) => r.relname);

  for (const t of tables) {
    if (first) {
      await c.query(`ALTER TABLE ${q(t)} ADD COLUMN IF NOT EXISTS tenant_id UUID NOT NULL DEFAULT '${first}'::uuid`);
    } else {
      await c.query(`ALTER TABLE ${q(t)} ADD COLUMN IF NOT EXISTS tenant_id UUID`);
      const orphan = await c.query(`SELECT 1 FROM ${q(t)} WHERE tenant_id IS NULL LIMIT 1`);
      // Banco novo: só a linha padrão de metas existe, e ela é criada por vidraçaria.
      if (orphan.rowCount) await c.query(`DELETE FROM ${q(t)} WHERE tenant_id IS NULL`);
      await c.query(`ALTER TABLE ${q(t)} ALTER COLUMN tenant_id SET NOT NULL`);
    }
    // Sem vidraçaria na sessão só acontece com a versão antiga do servidor, que tinha uma única:
    // assim dá para voltar a versão sem parar de gravar.
    await c.query(`ALTER TABLE ${q(t)} ALTER COLUMN tenant_id SET DEFAULT ${first ? `COALESCE(${TENANT},'${first}'::uuid)` : TENANT}`);
    await c.query(`ALTER TABLE ${q(t)} ADD CONSTRAINT ${q(`${t}_tenant_fk`)}
      FOREIGN KEY (tenant_id) REFERENCES companies(id) ON DELETE CASCADE`);
    await c.query(`CREATE INDEX IF NOT EXISTS ${q(`idx_${t}_tenant`)} ON ${q(t)}(tenant_id)`);
  }

  // Números e códigos que eram únicos no sistema todo passam a ser únicos por vidraçaria.
  const perTenant: Array<[string, string]> = [
    ["products", "sku"],
    ["operational_purchase_requests", "request_number"],
    ["work_purchase_requests_v12", "request_number"],
    ["schedule_resources_v13", "resource_type,name"],
    ["operational_indicator_settings_v14", "id"]
  ];
  for (const [t, cols] of perTenant) {
    if (!tables.includes(t)) continue;
    const old = await c.query(
      `SELECT con.conname FROM pg_constraint con
       WHERE con.conrelid=$1::regclass AND con.contype IN ('u','p')
         AND (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
              FROM unnest(con.conkey) WITH ORDINALITY k(num,ord)
              JOIN pg_attribute a ON a.attrelid=con.conrelid AND a.attnum=k.num)=$2`, [t, cols]);
    for (const row of old.rows) await c.query(`ALTER TABLE ${q(t)} DROP CONSTRAINT ${q(row.conname)}`);
    await c.query(`ALTER TABLE ${q(t)} ADD CONSTRAINT ${q(`${t}_por_vidracaria`)} UNIQUE (tenant_id,${cols})`);
  }
  await c.query(`DROP INDEX IF EXISTS idx_works_work_number;
    CREATE UNIQUE INDEX idx_works_work_number ON works(tenant_id,work_number) WHERE work_number IS NOT NULL`);

  // Cada vidraçaria tem a própria numeração de compras: 1, 2, 3...
  if (tables.includes("work_purchase_requests_v12")) {
    await c.query(`
      CREATE OR REPLACE FUNCTION fx_numero_compra() RETURNS trigger LANGUAGE plpgsql AS $f$
      BEGIN
        PERFORM pg_advisory_xact_lock(hashtext('fx_compra:' || NEW.tenant_id::text));
        SELECT COALESCE(MAX(request_number),0)+1 INTO NEW.request_number
          FROM work_purchase_requests_v12 WHERE tenant_id=NEW.tenant_id;
        RETURN NEW;
      END $f$;
      DROP TRIGGER IF EXISTS fx_numero_compra ON work_purchase_requests_v12;
      CREATE TRIGGER fx_numero_compra BEFORE INSERT ON work_purchase_requests_v12
        FOR EACH ROW EXECUTE FUNCTION fx_numero_compra();`);
  }

  // Papel restrito. O dono do banco ignora RLS, então as telas nunca consultam como dono.
  const role = await c.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [APP_ROLE]);
  if (!role.rowCount) await c.query(`CREATE ROLE ${APP_ROLE} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
  const danger = await c.query("SELECT 1 FROM pg_roles WHERE rolname=$1 AND (rolsuper OR rolbypassrls)", [APP_ROLE]);
  if (danger.rowCount) throw new Error(`O papel ${APP_ROLE} não pode ignorar RLS.`);
  await c.query(`GRANT ${APP_ROLE} TO CURRENT_USER`);

  const schema = q((await c.query("SELECT current_schema() s")).rows[0].s);
  await c.query(`GRANT USAGE ON SCHEMA ${schema} TO ${APP_ROLE}`);
  await c.query(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA ${schema} TO ${APP_ROLE}`);

  for (const t of tables) {
    // Uma linha só pode apontar para registros da mesma vidraçaria.
    const refs = await c.query(
      `SELECT a.attname col, r.relname ref, ra.attname refcol
       FROM pg_constraint con
       JOIN pg_class r ON r.oid=con.confrelid
       JOIN pg_attribute a ON a.attrelid=con.conrelid AND a.attnum=con.conkey[1]
       JOIN pg_attribute ra ON ra.attrelid=con.confrelid AND ra.attnum=con.confkey[1]
       WHERE con.conrelid=$1::regclass AND con.contype='f' AND cardinality(con.conkey)=1
         AND r.relname=ANY($2) AND r.relname<>$3 AND a.attname<>'tenant_id'`, [t, tables, t]);
    const check = [`tenant_id=${TENANT}`, ...refs.rows.map((r: any) =>
      `(${q(t)}.${q(r.col)} IS NULL OR EXISTS (SELECT 1 FROM ${q(r.ref)} x WHERE x.${q(r.refcol)}=${q(t)}.${q(r.col)}))`)];
    await c.query(`ALTER TABLE ${q(t)} ENABLE ROW LEVEL SECURITY`);
    await c.query(`DROP POLICY IF EXISTS vidracaria ON ${q(t)}`);
    await c.query(`CREATE POLICY vidracaria ON ${q(t)} FOR ALL TO ${APP_ROLE}
      USING (tenant_id=${TENANT}) WITH CHECK (${check.join(" AND ")})`);
    await c.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON ${q(t)} TO ${APP_ROLE}`);
  }
  for (const t of SHARED) {
    if ((await c.query("SELECT to_regclass($1) t", [t])).rows[0].t) await c.query(`GRANT SELECT ON ${q(t)} TO ${APP_ROLE}`);
  }

  // As visões precisam consultar com o papel de quem chama, senão mostrariam tudo.
  const version = Number((await c.query("SHOW server_version_num")).rows[0].server_version_num);
  if (version < 150000) throw new Error("O FX para várias vidraçarias precisa do PostgreSQL 15 ou mais novo.");
  const views = await c.query(
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname=current_schema() AND c.relkind='v'
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid=c.oid AND d.deptype='e')`);
  for (const v of views.rows) {
    await c.query(`ALTER VIEW ${q(v.relname)} SET (security_invoker=true)`);
    await c.query(`GRANT SELECT ON ${q(v.relname)} TO ${APP_ROLE}`);
  }
}

/** Preços de lançamento. Não mexe em plano que já tenha preço definido no painel. */
async function launchPrices(c: pg.PoolClient) {
  for (const [id, cents] of [["essencial", 14900], ["pro", 29900], ["enterprise", 69900]]) {
    await c.query("UPDATE saas_plans SET price_cents=$2 WHERE id=$1 AND price_cents IS NULL", [id, cents]);
  }
}

/** Etapas do banco, em ordem. Cada uma roda uma única vez. */
const STEPS: Array<[string, (c: pg.PoolClient) => Promise<void>]> = [
  ["016_varias_vidracarias", up],
  ["017_precos_de_lancamento", launchPrices]
];

async function migrate() {
  const done = await adminPool.query("SELECT to_regclass('fx_migrations') t");
  if (done.rows[0].t) {
    const r = await adminPool.query("SELECT 1 FROM fx_migrations WHERE version=ANY($1)", [STEPS.map(x => x[0])]);
    if (r.rowCount === STEPS.length) return;
  }
  const c = await adminPool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(hashtext('fx_migrations'))");
    await c.query("CREATE TABLE IF NOT EXISTS fx_migrations(version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
    for (const [version, step] of STEPS) {
      const applied = await c.query("SELECT 1 FROM fx_migrations WHERE version=$1", [version]);
      if (applied.rowCount) continue;
      await step(c);
      await c.query("INSERT INTO fx_migrations(version) VALUES($1)", [version]);
    }
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

let running: Promise<void> | null = null;
/** Garante o banco atualizado antes de atender. Se falhar, tenta de novo na próxima chamada. */
export function databaseReady() {
  running ??= migrate().catch(e => { running = null; throw e; });
  return running;
}
