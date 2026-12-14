import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir=mkdtempSync(join(tmpdir(),"rea-store-test-"));
process.env.DATA_DIR=dir;
const store=await import("../backend/store.js");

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

test.after(()=>{store.closeStore();rmSync(dir,{recursive:true,force:true});});
