import express from "express";

/**
 * No Express 4 um erro dentro de rota async não chega ao tratador de erros e a
 * tela fica esperando para sempre. Aqui todo erro de rota segue para ele.
 */
const proto = (express as any).Route.prototype;
for (const method of ["get", "post", "put", "patch", "delete"]) {
  const original = proto[method];
  proto[method] = function (...handlers: any[]) {
    return original.apply(this, handlers.flat(Infinity).map((h: any) =>
      typeof h !== "function" || h.length > 3 ? h : (req: any, res: any, next: any) => {
        try {
          const out = h(req, res, next);
          if (out && typeof out.catch === "function") out.catch(next);
        } catch (e) { next(e); }
      }));
  };
}
