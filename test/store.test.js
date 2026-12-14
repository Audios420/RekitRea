import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir=mkdtempSync(join(tmpdir(),"rea-store-test-"));
process.env.DATA_DIR=dir;
const store=await import("../backend/store.js");
const investigations=await import("../backend/investigation-store.js");

test("jobs persist and approval is bound to exact arguments and one use",()=>{
 const job=store.createJob("sample_tool",{path:"/workspace/sample.bin"});
 assert.equal(store.getJob(job.id).status,"queued");
 const approval=store.createApproval("write_tool",{target:"/workspace/out"});
 assert.equal(store.consumeApproval(approval.id,"write_tool",{target:"/workspace/other"}).ok,false);
 assert.equal(store.consumeApproval(approval.id,"write_tool",{target:"/workspace/out"}).ok,true);
 assert.equal(store.consumeApproval(approval.id,"write_tool",{target:"/workspace/out"}).ok,false);
 assert.equal(store.listJobs().some(item=>item.id===job.id),true);
});

test("running jobs are marked interrupted rather than replayed after restart",()=>{
 const job=store.createJob("slow_tool",{});
 store.setJobRunning(job.id);
 assert.equal(store.interruptRunningJobs(),1);
 assert.equal(store.getJob(job.id).status,"interrupted");
});

test("investigation remains active until every step completes",()=>{
 const plan={id:"investigation-status-test",title:"Status test",objective:"Verify aggregate status",model:"test-model",steps:[{id:"step-1",tool:"read_one",arguments:{}},{id:"step-2",tool:"read_two",arguments:{}}],usage:{totalTokens:12}};
 const saved=investigations.saveInvestigation(plan,{prompt:"test",maxTokens:1000,maxCostUsd:0.5});
 assert.equal(saved.status,"planned");
 investigations.setInvestigationStep(saved.id,0,"awaiting_approval");
 assert.equal(investigations.getInvestigation(saved.id).status,"awaiting_approval");
 investigations.setInvestigationStep(saved.id,0,"completed",{result:{ok:true}});
 assert.equal(investigations.getInvestigation(saved.id).status,"running");
 investigations.setInvestigationStep(saved.id,1,"completed",{result:{ok:true}});
 assert.equal(investigations.getInvestigation(saved.id).status,"completed");
});

test("investigation progress events persist and replay after a cursor",()=>{const plan={id:"investigation-events-test",title:"Events test",objective:"Verify event replay",model:"test-model",steps:[],usage:{totalTokens:1}};const saved=investigations.saveInvestigation(plan,{prompt:"test",maxTokens:100,maxCostUsd:0.5});const first=investigations.recordInvestigationEvent(saved.id,"turn.started","Turn started","info");investigations.recordInvestigationEvent(saved.id,"step.proposed","Tool proposed","warning");const replay=investigations.listInvestigationEvents(saved.id,first.id,10);assert.equal(replay.length,1);assert.equal(replay[0].message,"Tool proposed");assert.equal(replay[0].level,"warning");});

test("assistant turn and validated proposals commit as one durable batch",()=>{const plan={id:"investigation-atomic-test",title:"Atomic test",objective:"Verify atomic turn save",model:"test-model",steps:[],usage:{totalTokens:1}};const saved=investigations.saveInvestigation(plan,{prompt:"test",maxTokens:100,maxCostUsd:0.5});const proposals=investigations.commitInvestigationTurn(saved.id,{role:"assistant",content:"proposed",tool_calls:[{id:"call-1"}]},[{name:"read_tool",arguments:{target:"sample"},callId:"call-1"}]);assert.equal(proposals.length,1);assert.equal(investigations.listInvestigationMessages(saved.id).length,1);assert.equal(investigations.getInvestigation(saved.id).steps[0].tool_call_id,"call-1");assert.equal(investigations.getInvestigation(saved.id).status,"awaiting_approval");});

test.after(()=>{store.closeStore();rmSync(dir,{recursive:true,force:true});});
