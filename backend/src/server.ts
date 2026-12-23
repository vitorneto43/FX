import 'dotenv/config';
import express from 'express';
import './lib/asyncErrors.js';
import cors from 'cors';
import {authRouter} from './routes/auth.js';
import {clientsRouter} from './routes/clients.js';
import {suppliersRouter} from './routes/suppliers.js';
import {productsRouter} from './routes/products.js';
import {stockRouter} from './routes/stock.js';
import {worksRouter} from './routes/works.js';
import {purchasesRouter} from './routes/purchases.js';
import {dashboardRouter} from './routes/dashboard.js';
import {usersRouter} from './routes/users.js';
import {planningRouter} from './routes/planning.js';
import {documentsRouter} from './routes/documents.js';
import {qualityRouter} from './routes/quality.js';
import { operationsRouter } from "./routes/operations.js";
import { operationalPanelRouter } from "./routes/operationalPanel.js";
import { technicalProjectsRouter } from "./routes/technicalProjects.js";
import { projectEngineeringRouter } from "./routes/projectEngineering.js";
import { workCentralRouter } from "./routes/workCentral.js";
import { technicalReportsRouter } from "./routes/technicalReports.js";
import { workStockRouter } from "./routes/workStock.js";
import { workPurchasesRouter } from "./routes/workPurchases.js";
import { workScheduleRouter } from "./routes/workSchedule.js";
import { operationalIndicatorsRouter } from "./routes/operationalIndicators.js";
import { workFinanceRouter } from "./routes/workFinance.js";
import {allowedOrigins} from './lib/companies.js';
import {paymentPublicKey,stripeStatus} from './lib/stripe.js';
import {adminPool} from './lib/db.js';
import {databaseReady} from './lib/migrate.js';
import {billingRouter,plansRouter} from './routes/billing.js';
import {platformRouter} from './routes/platform.js';
import {partnersRouter} from './routes/partners.js';

if(!process.env.JWT_SECRET)throw new Error('JWT_SECRET não configurado.');
const app=express();
app.use(cors({origin:(origin,cb)=>{const a=allowedOrigins();if(!origin||a.open||a.list.includes(origin))return cb(null,true);cb(new Error('Origem não autorizada.'));}}));
app.use(express.json({limit:'12mb'}));
app.get('/',(_q,res)=>res.json({name:'FX API',status:'online'}));

// Atualiza o banco antes de atender. Sem a separação entre vidraçarias, nada é servido.
app.use((_q,res,next)=>{databaseReady().then(()=>next(),e=>{console.error('Migração',e);res.status(503).json({message:'O sistema está sendo atualizado. Tente de novo em instantes.',code:e?.code,step:'migration'});});});

app.get('/health',async(_q,res)=>{await adminPool.query('SELECT 1');res.json({ok:true,service:'FX API',version:'3.1',pagamento:await stripeStatus()});});
app.get('/api/payment-key',(_q,res)=>res.json({key:paymentPublicKey()}));
app.use('/api/plans',plansRouter);
app.use('/api/billing',billingRouter);
app.use('/api/platform',platformRouter);
app.use('/api/parceria',partnersRouter);
app.use('/api/auth',authRouter);
app.use('/api/dashboard',dashboardRouter);
app.use('/api/clients',clientsRouter);
app.use('/api/suppliers',suppliersRouter);
app.use('/api/products',productsRouter);
app.use('/api/stock',stockRouter);
app.use('/api/works',worksRouter);
app.use('/api/purchases',purchasesRouter);
app.use('/api/users',usersRouter);
app.use('/api/planning',planningRouter);
app.use('/api/documents',documentsRouter);
app.use('/api/quality',qualityRouter);
app.use('/api/operations',operationsRouter);
app.use('/api/operational-panel',operationalPanelRouter);
app.use('/api/technical-projects',technicalProjectsRouter);
app.use('/api/project-engineering',projectEngineeringRouter);
app.use('/api/work-central',workCentralRouter);
app.use('/api/technical-reports',technicalReportsRouter);
app.use('/api/work-stock',workStockRouter);
app.use('/api/work-purchases',workPurchasesRouter);
app.use('/api/work-schedule',workScheduleRouter);
app.use('/api/operational-indicators',operationalIndicatorsRouter);
app.use('/api/work-finance',workFinanceRouter);

app.use((_q,res)=>{res.status(404).json({message:'Endereço não encontrado.'});});

const FRIENDLY:Record<string,[number,string]>={
  '22P02':[400,'Algum campo foi preenchido de um jeito inválido.'],'22007':[400,'Data inválida.'],
  '22001':[400,'Algum campo está longo demais.'],'22003':[400,'Algum número é grande demais.'],
  '23502':[400,'Falta preencher um campo obrigatório.'],'23503':[409,'Este registro está ligado a outro, ou não existe mais.'],
  '23505':[409,'Já existe um registro com estes dados.'],'23514':[400,'Algum campo tem um valor que não é aceito.'],
  '42501':[404,'Registro não encontrado.']
};
app.use((e:any,_q:express.Request,res:express.Response,_n:express.NextFunction)=>{
  console.error(e);if(res.headersSent)return;
  const known=FRIENDLY[e?.code];
  if(known)return void res.status(known[0]).json({message:known[1]});
  const status=Number(e?.status)||500;
  res.status(status).json({message:status===500?'Erro interno. Tente de novo.':e.message});
});

const port=Number(process.env.PORT||3001);if(process.env.VERCEL!=='1')app.listen(port,()=>console.log(`FX API em http://localhost:${port}`));
export default app;
