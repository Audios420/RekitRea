import Database from "better-sqlite3";
import { mkdirSync, chmodSync } from "node:fs";
import { dirname, resolve } from "node:path";
import crypto from "node:crypto";

const file = resolve(process.env.DATA_DIR || "./data", "control-center.sqlite");
mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
const db = new Database(file);
chmodSync(file, 0o600);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");

db.exec(`
CREATE TABLE IF NOT EXISTS jobs (
 id TEXT PRIMARY KEY, tool TEXT NOT NULL, arguments_json TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('queued','running','completed','failed','interrupted')),
 result_json TEXT, error TEXT, created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT
);
CREATE INDEX IF NOT EXISTS jobs_created_at ON jobs(created_at DESC);
CREATE TABLE IF NOT EXISTS events (
 id TEXT PRIMARY KEY, type TEXT NOT NULL, message TEXT NOT NULL, level TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_at ON events(at DESC);
CREATE TABLE IF NOT EXISTS approvals (
 id TEXT PRIMARY KEY, tool TEXT NOT NULL, arguments_hash TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','consumed','expired','revoked')),
 created_at TEXT NOT NULL, expires_at TEXT NOT NULL, consumed_at TEXT
);
CREATE TABLE IF NOT EXISTS audit_events (
 id TEXT PRIMARY KEY, action TEXT NOT NULL, subject TEXT NOT NULL, details_json TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_at ON audit_events(at DESC);
`);

const now = () => new Date().toISOString();
const parse = (v, fallback = null) => { try { return v == null ? fallback : JSON.parse(v); } catch { return fallback; } };
const hash = (tool,args) => crypto.createHash("sha256").update(JSON.stringify({tool,args})).digest("hex");
const insertEvent = db.prepare("INSERT INTO events VALUES (@id,@type,@message,@level,@at)");
const insertAudit = db.prepare("INSERT INTO audit_events VALUES (@id,@action,@subject,@details_json,@at)");

export function recordEvent(type,message,level="info") {
 const item={id:crypto.randomUUID(),type,message:String(message).slice(0,500),level,at:now()};
 insertEvent.run(item);
 db.prepare("DELETE FROM events WHERE id IN (SELECT id FROM events ORDER BY at DESC LIMIT -1 OFFSET 500)").run();
 return item;
}
export function listEvents(limit=100) {
 return db.prepare("SELECT id,type,message,level,at FROM events ORDER BY at DESC LIMIT ?").all(Math.min(Math.max(Number(limit)||100,1),500));
}
export function audit(action,subject,details={}) {
 insertAudit.run({id:crypto.randomUUID(),action,subject:String(subject).slice(0,200),details_json:JSON.stringify(details).slice(0,10000),at:now()});
}
export function listAudit(limit=100) {
 return db.prepare("SELECT id,action,subject,details_json,at FROM audit_events ORDER BY at DESC LIMIT ?").all(Math.min(Math.max(Number(limit)||100,1),500)).map(x=>({...x,details:parse(x.details_json,{}),details_json:undefined}));
}
function mapJob(r) {
 if(!r)return null;
 return {id:r.id,tool:r.tool,arguments:parse(r.arguments_json,{}),status:r.status,result:parse(r.result_json),error:r.error,created_at:r.created_at,started_at:r.started_at,finished_at:r.finished_at};
}
const cols="id,tool,arguments_json,status,result_json,error,created_at,started_at,finished_at";
export function createJob(tool,args) {
 const job={id:crypto.randomUUID(),tool,arguments:args,status:"queued",result:null,error:null,created_at:now(),started_at:null,finished_at:null};
 db.prepare("INSERT INTO jobs (id,tool,arguments_json,status,created_at) VALUES (?,?,?,?,?)").run(job.id,tool,JSON.stringify(args),"queued",job.created_at);
 audit("job.created",job.id,{tool}); recordEvent("job","REA tool queued: "+tool,"warning"); return job;
}
export function getJob(id){return mapJob(db.prepare("SELECT "+cols+" FROM jobs WHERE id=?").get(id));}
export function listJobs(limit=100){return db.prepare("SELECT "+cols+" FROM jobs ORDER BY created_at DESC LIMIT ?").all(Math.min(Math.max(Number(limit)||100,1),500)).map(mapJob);}
export function queuedJobs(){return db.prepare("SELECT "+cols+" FROM jobs WHERE status='queued' ORDER BY created_at ASC").all().map(mapJob);}
export function setJobRunning(id){
 const at=now(),r=db.prepare("UPDATE jobs SET status='running',started_at=? WHERE id=? AND status='queued'").run(at,id);
 return r.changes?getJob(id):null;
}
export function finishJob(id,result){
 const raw=JSON.stringify(result??null),safe=raw.length>500000?JSON.stringify({truncated:true,preview:raw.slice(0,499000)}):raw;
 db.prepare("UPDATE jobs SET status=?,result_json=?,error=NULL,finished_at=? WHERE id=? AND status='running'").run(result?.isError?"failed":"completed",safe,now(),id);
 const job=getJob(id); if(job){recordEvent("job","REA tool "+job.status+": "+job.tool,job.status==="completed"?"success":"warning");audit("job.finished",id,{status:job.status});} return job;
}
export function failJob(id,error,status="failed"){
 db.prepare("UPDATE jobs SET status=?,error=?,finished_at=? WHERE id=? AND status IN ('queued','running')").run(status,String(error||"Operation failed").slice(0,2000),now(),id);
 const job=getJob(id);if(job){recordEvent("job","REA tool "+status+": "+job.tool,"warning");audit("job."+status,id,{error:job.error});}return job;
}
export function interruptRunningJobs(){
 const rows=db.prepare("SELECT id FROM jobs WHERE status='running'").all();
 db.transaction(()=>{for(const r of rows)failJob(r.id,"Process restarted during operation; review before retrying.","interrupted");})();
 return rows.length;
}
export function createApproval(tool,args,ttlMs=300000){
 const id=crypto.randomUUID(),created_at=now(),expires_at=new Date(Date.now()+ttlMs).toISOString();
 db.prepare("INSERT INTO approvals (id,tool,arguments_hash,status,created_at,expires_at) VALUES (?,?,?,'pending',?,?)").run(id,tool,hash(tool,args),created_at,expires_at);
 audit("approval.created",id,{tool,expires_at});return{id,tool,created_at,expires_at};
}
export function consumeApproval(id,tool,args){
 const row=db.prepare("SELECT * FROM approvals WHERE id=?").get(id);
 if(!row||row.status!=="pending")return{ok:false,reason:"Approval missing, expired, or already used"};
 if(Date.parse(row.expires_at)<=Date.now()){db.prepare("UPDATE approvals SET status='expired' WHERE id=?").run(id);return{ok:false,reason:"Approval expired; request a new approval"};}
 if(row.tool!==tool||row.arguments_hash!==hash(tool,args))return{ok:false,reason:"Approval does not match this exact tool and argument set"};
 const changed=db.prepare("UPDATE approvals SET status='consumed',consumed_at=? WHERE id=? AND status='pending'").run(now(),id);
 if(!changed.changes)return{ok:false,reason:"Approval was already consumed"};
 audit("approval.consumed",id,{tool});return{ok:true};
}
export function closeStore(){db.close();}
