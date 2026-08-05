import { pool } from './db.js';
export async function audit(userId:string|undefined,action:string,entityType:string,entityId:string|undefined,details:unknown){
  await pool.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5::jsonb)`,[userId??null,action,entityType,entityId??null,JSON.stringify(details??{})]);
}
