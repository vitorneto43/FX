import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { adminPool, runAsTenant } from "../lib/db.js";
import { canWrite, type Company } from "../lib/companies.js";
import { isPlatformAdmin, refreshIfDue } from "../lib/stripe.js";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "manager" | "operator";
};

export type AuthRequest = Request & { user?: AuthUser; company?: Company };

/** Confere o login no banco e prende todas as consultas à vidraçaria da pessoa. */
async function identify(req: AuthRequest, res: Response, next: NextFunction, allowBlocked: boolean) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Token ausente." });
  }

  let id: string;
  try {
    id = (jwt.verify(header.slice(7), process.env.JWT_SECRET!) as AuthUser).id;
  } catch {
    return res.status(401).json({ message: "Token inválido ou expirado." });
  }

  const u = (await adminPool.query("SELECT id,name,email,role,active,tenant_id FROM users WHERE id=$1", [id])).rows[0];
  if (!u || !u.active) return res.status(401).json({ message: "Acesso desativado." });
  const found = (await adminPool.query("SELECT * FROM companies WHERE id=$1", [u.tenant_id])).rows[0] as Company | undefined;
  if (!found) return res.status(401).json({ message: "Vidraçaria não encontrada." });

  req.user = { id: u.id, name: u.name, email: u.email, role: u.role };
  req.company = await refreshIfDue(found);

  if (!allowBlocked && !["GET", "HEAD"].includes(req.method) && !canWrite(req.company)) {
    return res.status(402).json({
      message: "O acesso da sua vidraçaria está só para consulta. Escolha um plano para voltar a gravar."
    });
  }
  runAsTenant(u.tenant_id, () => next());
}

export function authRequired(req: AuthRequest, res: Response, next: NextFunction) {
  identify(req, res, next, false).catch(next);
}

/** Para plano, pagamento e painel da plataforma: funciona mesmo com a vidraçaria vencida. */
export function authForAccount(req: AuthRequest, res: Response, next: NextFunction) {
  identify(req, res, next, true).catch(next);
}

export function requireRole(...roles: AuthUser["role"][]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Sem permissão para esta operação." });
    }
    next();
  };
}

export function platformOnly(req: AuthRequest, res: Response, next: NextFunction) {
  const email = req.user?.email;
  (email ? isPlatformAdmin(email) : Promise.resolve(false)).then(
    ok => ok ? next() : res.status(403).json({ message: "Sem permissão para esta operação." }), next);
}
