import "dotenv/config";
import express from "express";
import cors from "cors";
import { pool } from "./lib/db.js";
import { authRouter } from "./routes/auth.js";
import { clientsRouter } from "./routes/clients.js";
import { suppliersRouter } from "./routes/suppliers.js";
import { productsRouter } from "./routes/products.js";
import { stockRouter } from "./routes/stock.js";
import { worksRouter } from "./routes/works.js";
import { purchasesRouter } from "./routes/purchases.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { usersRouter } from "./routes/users.js";

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET não configurado.");
}

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",") ?? true }));
app.use(express.json({ limit: "2mb" }));

app.get("/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ ok: true, service: "FX API" });
});

app.use("/api/auth", authRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/clients", clientsRouter);
app.use("/api/suppliers", suppliersRouter);
app.use("/api/products", productsRouter);
app.use("/api/stock", stockRouter);
app.use("/api/works", worksRouter);
app.use("/api/purchases", purchasesRouter);
app.use("/api/users", usersRouter);

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(500).json({ message: "Erro interno do servidor." });
});

const port = Number(process.env.PORT || 3001);

if (process.env.NODE_ENV !== "production") {
  app.listen(port, () => {
    console.log(`FX API em http://localhost:${port}`);
  });
}

export default app;
