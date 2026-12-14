import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { listReaTools, callReaTool, closeReaClient } from "./rea-client.js";
import { recordEvent, listEvents, audit, listAudit, createJob, getJob, listJobs, queuedJobs, setJobRunning, finishJob, failJob, interruptRunningJobs, createApproval, consumeApproval, closeStore } from "./store.js";

const root=fileURLToPath(new URL("../",import.meta.url));
const publicDir=join(root,"public");
const dataDir=resolve(process.env.DATA_DIR||join(root,"data"));
const host=process.env.HOST||"127.0.0.1";
const port=Number(process.env.PORT||3000);
const token=process.env.DASHBOARD_TOKEN||"";
const startedAt=Date.now();
const mime={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".svg":"image/svg+xml"};
let workerActive=false;
const MAX_BODY=128_000;
const MAX_RESULT=500_000;

if(process.env.NODE_ENV==="production" && (!token || token.length<32)) {
 throw new Error("DASHBOARD_TOKEN must be set to at least 32 characters in production");
}
const interrupted=interruptRunningJobs();
recordEvent("system","REA Control Center API started; SQLite persistence enabled","success");
if(interrupted)recordEvent("system",interrupted+" in-progress job(s) marked interrupted after restart","warning");

function send(res,status,data,headers={}) {
 res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers});
 res.end(JSON.stringify(data));
}
function authorized(req) {
 if(!token)return process.env.NODE_ENV!=="production";
 const value=req.headers.authorization||"";
 const candidate=value.startsWith("Bearer ")?value.slice(7):"";
 const a=Buffer.from(candidate),b=Buffer.from(token);
 return a.length===b.length&&crypto.timingSafeEqual(a,b);
}
async function body(req) {
 const type=String(req.headers["content-type"]||"").split(";")[0].trim().toLowerCase();
 if(type!=="application/json")throw Object.assign(new Error("Content-Type must be application/json"),{status:415});
 let raw="";
 for await(const chunk of req) {
  raw+=chunk;
  if(Buffer.byteLength(raw)>MAX_BODY)throw Object.assign(new Error("Request body too large"),{status:413});
 }
 try{return raw?JSON.parse(raw):{};}catch{throw Object.assign(new Error("Malformed JSON body"),{status:400});}
}
function validateSchema(value,schema,path="$",depth=0) {
 if(depth>20)return "Schema nesting limit exceeded at "+path;
 if(!schema||typeof schema!=="object")return null;
 if(schema.enum&&!schema.enum.some(x=>JSON.stringify(x)===JSON.stringify(value)))return path+" must match an allowed value";
 const type=schema.type;
 if(type==="object"||(type===undefined&&schema.properties&&value&&typeof value==="object"&&!Array.isArray(value))) {
  if(!value||typeof value!=="object"||Array.isArray(value))return path+" must be an object";
  for(const key of schema.required||[])if(!Object.prototype.hasOwnProperty.call(value,key))return path+"."+key+" is required";
  if(schema.additionalProperties===false)for(const key of Object.keys(value))if(!schema.properties||!Object.prototype.hasOwnProperty.call(schema.properties,key))return path+"."+key+" is not allowed";
  for(const [key,child] of Object.entries(schema.properties||{}))if(Object.prototype.hasOwnProperty.call(value,key)){const err=validateSchema(value[key],child,path+"."+key,depth+1);if(err)return err;}
 } else if(type==="array") {
  if(!Array.isArray(value))return path+" must be an array";
  if(schema.minItems!==undefined&&value.length<schema.minItems)return path+" has too few items";
  if(schema.maxItems!==undefined&&value.length>schema.maxItems)return path+" has too many items";
  if(schema.items)for(let i=0;i<value.length;i++){const err=validateSchema(value[i],schema.items,path+"["+i+"]",depth+1);if(err)return err;}
 } else if(type==="string") {
  if(typeof value!=="string")return path+" must be a string";
  if(schema.minLength!==undefined&&value.length<schema.minLength)return path+" is too short";
  if(schema.maxLength!==undefined&&value.length>schema.maxLength)return path+" is too long";
  if(schema.pattern){try{if(!new RegExp(schema.pattern).test(value))return path+" has an invalid format";}catch{}}
 } else if(type==="integer") {
  if(!Number.isInteger(value))return path+" must be an integer";
 } else if(type==="number") {
  if(typeof value!=="number"||!Number.isFinite(value))return path+" must be a finite number";
 } else if(type==="boolean"&&typeof value!=="boolean")return path+" must be a boolean";
 else if(type==="null"&&value!==null)return path+" must be null";
 if((type==="number"||type==="integer")&&typeof value==="number") {
  if(schema.minimum!==undefined&&value<schema.minimum)return path+" is below the minimum";
  if(schema.maximum!==undefined&&value>schema.maximum)return path+" exceeds the maximum";
 }
 return null;
}
async function reaCatalog() {
 const result=await listReaTools();
 return (result.tools||[]).map(tool=>({name:tool.name,description:tool.description||"",inputSchema:tool.inputSchema||{type:"object",properties:{}},annotations:tool.annotations||{}}));
}
function publicJob(job) {
 if(!job)return null;
 const result=job.result;
 let safeResult=result;
 if(result&&JSON.stringify(result).length>MAX_RESULT)safeResult={truncated:true};
 return {...job,result:safeResult};
}
async function executeJob(job) {
 const running=setJobRunning(job.id);
 if(!running)return;
 recordEvent("job","REA tool started: "+job.tool,"info");
 try {
  const result=await callReaTool(job.tool,job.arguments);
  finishJob(job.id,result);
 } catch(error) {
  failJob(job.id,error.message||"REA tool call failed");
 }
}
async function pumpQueue() {
 if(workerActive)return;
 workerActive=true;
 try {
  for(const job of queuedJobs())await executeJob(job);
 } finally {workerActive=false;}
}

const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://"+(req.headers.host||"localhost"));
 if(url.pathname.startsWith("/api/")) {
  if(url.pathname!=="/api/health"&&!authorized(req))return send(res,401,{error:"Unauthorized"});
  try {
   if(req.method==="GET"&&url.pathname==="/api/health")return send(res,200,{ok:true,service:"rea-control-center",uptime_seconds:Math.floor((Date.now()-startedAt)/1000),timestamp:new Date().toISOString()});
   if(req.method==="GET"&&url.pathname==="/api/status") {
    let rea={connected:false,tools:0,error:null};
    try{const tools=await reaCatalog();rea={connected:true,tools:tools.length,error:null};}catch(error){rea.error=error.message||"Unable to connect to REA";}
    const all=listJobs(500);
    return send(res,200,{service:"online",adapter:rea.connected?"connected":"disconnected",rea,openrouter:Boolean(process.env.OPENROUTER_API_KEY),jobs:all.length,queued:all.filter(x=>x.status==="queued").length,running:all.filter(x=>x.status==="running").length,uptime_seconds:Math.floor((Date.now()-startedAt)/1000),storage:"sqlite"});
   }
   if(req.method==="GET"&&url.pathname==="/api/rea/tools")return send(res,200,{connected:true,tools:await reaCatalog()});
   if(req.method==="GET"&&url.pathname==="/api/jobs")return send(res,200,{jobs:listJobs(100).map(publicJob)});
   if(req.method==="GET"&&url.pathname==="/api/jobs/")return send(res,404,{error:"Job id required"});
   if(req.method==="GET"&&url.pathname.startsWith("/api/jobs/")) {
    const id=url.pathname.slice("/api/jobs/".length);
    if(!/^[0-9a-f-]{36}$/i.test(id))return send(res,400,{error:"Invalid job id"});
    const job=getJob(id);return job?send(res,200,{job:publicJob(job)}):send(res,404,{error:"Job not found"});
   }
   if(req.method==="GET"&&url.pathname==="/api/events")return send(res,200,{events:listEvents(100)});
   if(req.method==="GET"&&url.pathname==="/api/audit")return send(res,200,{events:listAudit(200)});
   if(req.method==="GET"&&url.pathname==="/api/models") {
    const key=process.env.OPENROUTER_API_KEY;
    if(!key)return send(res,503,{connected:false,models:[],message:"OPENROUTER_API_KEY is not configured"});
    const response=await fetch((process.env.OPENROUTER_BASE_URL||"https://openrouter.ai/api/v1")+"/models",{headers:{Authorization:"Bearer "+key}});
    if(!response.ok)return send(res,502,{connected:false,models:[],message:"OpenRouter returned HTTP "+response.status});
    const data=await response.json();return send(res,200,{connected:true,models:(data.data||[]).slice(0,100).map(m=>({id:m.id,name:m.name||m.id,context_length:m.context_length}))});
   }
   if(req.method==="POST"&&url.pathname==="/api/approvals") {
    const input=await body(req),toolName=String(input.tool||"").trim(),args=input.arguments??{};
    if(!toolName||!args||typeof args!=="object"||Array.isArray(args))return send(res,400,{error:"Tool and JSON object arguments are required"});
    const tools=await reaCatalog(),selected=tools.find(t=>t.name===toolName);
    if(!selected)return send(res,400,{error:"Unknown REA tool"});
    const schemaError=validateSchema(args,selected.inputSchema);
    if(schemaError)return send(res,400,{error:"Invalid tool arguments: "+schemaError});
    const approval=createApproval(toolName,args);
    audit("approval.requested",approval.id,{tool:toolName});
    return send(res,201,{approval,notice:"This approval is bound to this exact tool and argument set and expires in five minutes."});
   }
   if(req.method==="POST"&&url.pathname==="/api/jobs") {
    const input=await body(req),toolName=String(input.tool||"").trim(),args=input.arguments??{};
    if(!toolName||!args||typeof args!=="object"||Array.isArray(args))return send(res,400,{error:"Select a REA tool and provide a JSON object of arguments"});
    const tools=await reaCatalog(),selected=tools.find(t=>t.name===toolName);
    if(!selected)return send(res,400,{error:"Unknown REA tool. Refresh the tool catalog and select an advertised tool."});
    const schemaError=validateSchema(args,selected.inputSchema);
    if(schemaError)return send(res,400,{error:"Invalid tool arguments: "+schemaError});
    const readOnly=selected.annotations.readOnlyHint===true;
    const destructive=selected.annotations.destructiveHint===true;
    if(!readOnly||destructive) {
     const consumed=consumeApproval(String(input.approvalId||""),toolName,args);
     if(!consumed.ok)return send(res,403,{needs_approval:true,error:consumed.reason});
    }
    const job=createJob(toolName,args);
    audit("job.accepted",job.id,{tool:toolName,readOnly});
    void pumpQueue();
    return send(res,202,{job:publicJob(job)});
   }
   if(req.method==="POST"&&url.pathname==="/api/openrouter/test") {
    const input=await body(req);
    if(!process.env.OPENROUTER_API_KEY)return send(res,503,{error:"OpenRouter API key is not configured on the server"});
    const response=await fetch((process.env.OPENROUTER_BASE_URL||"https://openrouter.ai/api/v1")+"/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+process.env.OPENROUTER_API_KEY,"Content-Type":"application/json","HTTP-Referer":process.env.OPENROUTER_SITE_URL||"https://rea.rekit.tech","X-Title":process.env.OPENROUTER_APP_NAME||"REA Control Center"},body:JSON.stringify({model:String(input.model||"openrouter/auto"),messages:[{role:"user",content:"Reply with exactly: OpenRouter connection successful."}],max_tokens:30})});
    const data=await response.json();return send(res,response.status,response.ok?{ok:true,reply:data.choices?.[0]?.message?.content||"Connected"}:{ok:false,error:data.error?.message||"OpenRouter request failed"});
   }
   return send(res,404,{error:"API route not found"});
  } catch(error) {return send(res,error.status||502,{error:error.message||"Request failed"});}
 }
 if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405);return res.end();}
 let requested;
 try{requested=url.pathname==="/"?"index.html":decodeURIComponent(url.pathname.slice(1));}catch{res.writeHead(400);return res.end();}
 const file=resolve(publicDir,requested),rel=relative(publicDir,file);
 if(rel===".."||rel.startsWith(".."+sep)||isAbsolute(rel)){res.writeHead(403);return res.end();}
 try{const data=await readFile(file);res.writeHead(200,{"content-type":mime[extname(file)]||"application/octet-stream","cache-control":"no-cache"});res.end(req.method==="HEAD"?undefined:data);}
 catch{res.writeHead(404,{"content-type":"text/plain"});res.end("Not found");}
});
server.listen(port,host,()=>{console.log("REA Control Center listening on http://"+host+":"+port);void pumpQueue();});
async function shutdown(){
 server.close();
 await closeReaClient().catch(()=>{});
 closeStore();
 process.exit(0);
}
process.on("SIGTERM",shutdown);
process.on("SIGINT",shutdown);
