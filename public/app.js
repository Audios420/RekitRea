const $ = (id) => document.getElementById(id);
let dashboardToken = sessionStorage.getItem("rea_dashboard_token") || "";
let reaTools = [];
let currentInvestigationId = null;
const headers = () => ({ "Content-Type": "application/json", ...(dashboardToken ? { Authorization: "Bearer " + dashboardToken } : {}) });
async function api(path, options = {}) {
  let response = await fetch(path, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
  if (response.status === 401) {
    const entered = prompt("Dashboard access token (stored only in this browser tab):");
    if (entered) { dashboardToken = entered; sessionStorage.setItem("rea_dashboard_token", entered); response = await fetch(path, { ...options, headers: { ...headers(), ...(options.headers || {}) } }); }
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || "Request failed (" + response.status + ")");
  return data;
}
function timeAgo(value) { const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000)); return seconds < 60 ? seconds + "s ago" : seconds < 3600 ? Math.floor(seconds/60) + "m ago" : Math.floor(seconds/3600) + "h ago"; }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
function renderEvents(items) {
  $("events").innerHTML = items.length ? items.slice(0, 12).map(e => '<div class="event"><i class="event-dot '+(e.level || "info")+'"></i><div><p>'+escapeHtml(e.message)+'</p><time>'+timeAgo(e.at)+'</time></div></div>').join("") : '<div class="empty">No activity recorded.</div>';
}
function summarizeResult(job) {
  if (job.error) return job.error;
  if (!job.result) return "Waiting for tool response";
  const content = (job.result.content || []).filter(x => x.type === "text").map(x => x.text).join(" ");
  return content.slice(0, 160) || (job.result.isError ? "Tool returned an error" : "Tool completed");
}
function renderJobs(items) {
  $("metric-jobs").textContent = items.filter(j => j.status === "queued" || j.status === "running").length;
  $("jobs-table").innerHTML = items.length ? items.slice(0, 20).map(j => '<tr><td>'+escapeHtml(j.tool)+'</td><td>'+escapeHtml(summarizeResult(j))+'</td><td>REA MCP</td><td><span class="state '+(j.status === "completed" ? "good" : "warn")+'">'+escapeHtml(j.status.toUpperCase())+'</span></td><td>'+timeAgo(j.created_at)+'</td></tr>').join("") : '<tr><td colspan="5" class="empty">No REA operations yet. Start one to see real tool execution here.</td></tr>';
}
async function loadTools() {
  try {
    const data = await api("/api/rea/tools");
    reaTools = data.tools || [];
    $("tool-select").innerHTML = '<option value="">Choose a tool…</option>' + reaTools.map(t => '<option value="'+escapeHtml(t.name)+'">'+escapeHtml(t.name)+'</option>').join("");
    $("integration-rea").textContent = reaTools.length + " tools discovered from the live REA MCP server.";
    $("state-rea").textContent = "CONNECTED";
    $("state-rea").className = "state good";
    $("rea-state").textContent = reaTools.length + " MCP tools available";
    $("metric-api").textContent = "ONLINE";
    $("health-pill").textContent = "REA CONNECTED";
    $("health-pill").className = "status-pill ok";
    $("health-score").textContent = "94";
    $("health-message").textContent = "Dashboard API connected to the REA MCP server. Tool availability still depends on the selected target and installed analysis providers.";
    updateToolDescription();
  } catch (error) {
    $("tool-select").innerHTML = '<option value="">REA unavailable</option>';
    $("integration-rea").textContent = error.message;
    $("state-rea").textContent = "DISCONNECTED";
    $("state-rea").className = "state warn";
    $("rea-state").textContent = "MCP offline";
  }
}
function updateToolDescription() {
  const tool = reaTools.find(t => t.name === $("tool-select").value);
  if (!tool) { $("tool-description").textContent = "Select an advertised REA tool. Its input schema will be shown below."; return; }
  const readOnly = tool.annotations?.readOnlyHint === true;
  $("tool-description").textContent = (tool.description || "No description supplied by REA.") + (readOnly ? " [REA marks this tool read-only.]" : " [Not marked read-only: explicit approval is required.]");
  const schema = tool.inputSchema || { type:"object", properties:{} };
  $("tool-arguments").value = JSON.stringify(schema.properties && Object.keys(schema.properties).length ? Object.fromEntries(Object.entries(schema.properties).filter(([k,v]) => v.default !== undefined).map(([k,v]) => [k,v.default])) : {}, null, 2);
}
async function refresh() {
  try {
    const [status, events, jobs] = await Promise.all([api("/api/status"), api("/api/events"), api("/api/jobs")]);
    $("connection").innerHTML = '<i style="background:#17d6a2"></i> Connected';
    $("metric-api").textContent = "ONLINE";
    $("metric-model").textContent = status.openrouter ? "READY*" : "OFFLINE";
    $("metric-uptime").textContent = status.uptime_seconds < 3600 ? Math.floor(status.uptime_seconds/60)+"m" : Math.floor(status.uptime_seconds/3600)+"h";
    $("model-state").textContent = status.openrouter ? "Key configured" : "Not configured";
    $("integration-model").textContent = status.openrouter ? "API key configured on server" : "API key not configured";
    $("state-model").textContent = status.openrouter ? "CONFIGURED" : "NOT CONFIGURED";
    renderEvents(events.events || []); renderJobs(jobs.jobs || []);
    if (status.rea?.connected) {
      $("health-pill").textContent = "REA CONNECTED"; $("health-pill").className = "status-pill ok";
      $("health-score").textContent = "94"; $("rea-state").textContent = status.rea.tools + " MCP tools available";
      $("integration-rea").textContent = status.rea.tools + " tools discovered from the live REA MCP server.";
      $("state-rea").textContent = "CONNECTED"; $("state-rea").className = "state good";
    } else {
      $("health-pill").textContent = "REA OFFLINE"; $("health-pill").className = "status-pill";
      $("health-score").textContent = "--"; $("rea-state").textContent = "MCP offline";
      $("integration-rea").textContent = status.rea?.error || "REA MCP server unavailable";
      $("state-rea").textContent = "DISCONNECTED"; $("state-rea").className = "state warn";
    }
    $("health-message").textContent = status.rea?.connected ? "Dashboard API is connected to REA. Individual operations may still require target-specific providers." : "Dashboard API online, but REA MCP server is not connected.";
  } catch (error) {
    $("connection").innerHTML = '<i style="background:#ff536d"></i> Disconnected';
    $("health-pill").textContent = "API ERROR"; $("health-score").textContent = "--";
    $("health-message").textContent = error.message + ". Check server configuration and access token.";
    $("metric-api").textContent = "ERROR";
  }
  $("footer-time").textContent = new Date().toLocaleString();
}
function showModal() { $("modal").hidden = false; }
function hideModal() { $("modal").hidden = true; $("form-message").textContent = ""; }
$("new-job").addEventListener("click", async () => { showModal(); await loadTools(); });
$("close-modal").addEventListener("click", hideModal);
$("cancel-modal").addEventListener("click", hideModal);
$("refresh").addEventListener("click", async () => { await loadTools(); await refresh(); });
$("tool-select").addEventListener("change", updateToolDescription);
$("job-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  let args;
  try { args = JSON.parse($("tool-arguments").value || "{}"); }
  catch { $("form-message").textContent = "Arguments must be valid JSON."; return; }
  if (!args || typeof args !== "object" || Array.isArray(args)) { $("form-message").textContent = "Arguments must be a JSON object."; return; }
  const button = e.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true; button.textContent = "Starting…";
  try {
    const tool = reaTools.find(item => item.name === $("tool-select").value);
    if (!tool) throw new Error("Select a valid REA tool.");
    const needsApproval = tool.annotations?.readOnlyHint !== true || tool.annotations?.destructiveHint === true;
    let approvalId;
    if (needsApproval) {
      if (!$("confirm-nonreadonly").checked) throw new Error("Review the tool and arguments, then check the approval box.");
      const approval = await api("/api/approvals", { method:"POST", body:JSON.stringify({ tool:tool.name, arguments:args }) });
      approvalId = approval.approval.id;
    }
    await api("/api/jobs", { method:"POST", body:JSON.stringify({ tool:tool.name, arguments:args, approvalId }) });
    $("form-message").textContent = "REA operation submitted and saved. Follow its status in Analysis Jobs."; 
    await refresh(); setTimeout(hideModal, 1100);
  } catch (error) { $("form-message").textContent = error.message; }
  finally { button.disabled = false; button.textContent = "Run REA tool"; }
});

const stepApprovalIds = new Map();
async function loadInvestigationModels(){
 const select=$("investigation-model"),note=$("model-list-note");
 try{const data=await api("/api/models");if(!data.connected||!data.models?.length)throw new Error(data.message||"No models returned");
 const preferred="openai/gpt-4.1-mini";const models=data.models.slice().sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 if(!models.some(m=>m.id===preferred))models.unshift({id:preferred,name:preferred});
 select.innerHTML=models.map(m=>'<option value="'+escapeHtml(m.id)+'">'+escapeHtml(m.name||m.id)+'</option>').join("");select.value=preferred;note.textContent=models.length+" models available. Open the dropdown and scroll to browse.";
 }catch(error){note.textContent="Model list unavailable: "+error.message+". Default model remains selectable.";}
}
function stepCard(step,index){const status=step.status||"pending",approval=step.approval_id||stepApprovalIds.get(index);
 return '<article class="plan-step"><div class="step-top"><strong>'+String(index+1)+'. '+escapeHtml(step.tool)+'</strong><span class="state '+(status==="completed"?"good":"warn")+'">'+escapeHtml(status.toUpperCase())+'</span></div><p>'+escapeHtml(step.purpose||"")+'</p><small>Expected evidence: '+escapeHtml(step.expectedEvidence||"Not specified")+'</small><details><summary>Review exact arguments</summary><pre>'+escapeHtml(JSON.stringify(step.arguments||{},null,2))+'</pre><p>'+escapeHtml(step.rationale||"")+'</p></details><div class="step-actions">'+(status==="completed"?'<span class="state good">EXECUTED</span>':status==="failed"?'<span class="state warn">FAILED</span>':'<button class="secondary step-approval" data-position="'+index+'" '+(approval?'disabled':'')+'>'+(approval?'Approval issued':'Request approval')+'</button><button class="primary step-execute" data-position="'+index+'" '+(approval?'':'disabled')+'>Execute approved step</button>')+'<span class="step-feedback" id="step-feedback-'+index+'">'+(status==="completed"?'Result saved':approval?'Approved; ready to execute':'No approval yet')+'</span></div>'+(step.result?'<pre>'+escapeHtml(JSON.stringify(step.result,null,2).slice(0,12000))+'</pre>':'')+'</article>';
}
function renderInvestigationPlan(plan){currentInvestigationId=plan.id;const c=$("investigation-plan"),esc=escapeHtml;c.hidden=false;
 c.innerHTML='<div class="plan-heading"><div><span class="eyebrow">REVIEWABLE PLAN · NOT EXECUTED</span><h4>'+esc(plan.title)+'</h4><p>'+esc(plan.objective)+'</p></div><span class="state warn">REVIEW EACH STEP</span></div>'+(plan.assumptions?.length?'<div class="plan-notes"><strong>Assumptions / blockers</strong><ul>'+plan.assumptions.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'')+(plan.risks?.length?'<div class="plan-notes"><strong>Risks</strong><ul>'+plan.risks.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'')+'<div class="plan-steps">'+plan.steps.map((step,i)=>stepCard(step,i)).join('')+'</div><div class="plan-foot">Model: '+esc(plan.model)+' · Planning tokens: '+Number(plan.usage?.totalTokens||0)+' · Plan ID: '+esc(plan.id)+'</div><p class="plan-notes">Planning does not execute tools. Request approval for a step, inspect the exact arguments, then execute it separately.</p>';
}
function renderSavedInvestigation(item,assistantText,notice){currentInvestigationId=item.id;const c=$("investigation-plan"),esc=escapeHtml,steps=item.steps||[];c.hidden=false;
 c.innerHTML='<div class="plan-heading"><div><span class="eyebrow">SAVED INVESTIGATION · '+esc(String(item.status).toUpperCase())+'</span><h4>'+esc(item.title)+'</h4><p>'+esc(assistantText||notice||"Investigation updated")+'</p></div></div><div class="plan-steps">'+steps.map((step,i)=>stepCard(step,i)).join('')+'</div><div class="plan-foot">Continuation tokens '+Number(item.used_tokens||0)+'/'+Number(item.max_tokens||0)+' · Usage cost '+Number(item.used_cost_usd||0).toFixed(4)+'/'+Number(item.max_cost_usd||0).toFixed(2)+'</div>'+(item.status==="cost_unverified"||item.status==="budget_exhausted"||item.status==="failed"?'<p class="plan-notes">Further model turns are blocked: '+esc(item.status.replaceAll("_"," "))+'.</p>':'<button class="primary" id="continue-investigation">Continue investigation</button>');if(notice)$("director-message").textContent=notice;
}
$("plan-investigation").addEventListener("click",async()=>{const prompt=$("investigation-prompt").value.trim();if(!prompt){$("director-message").textContent="Describe what you want to investigate first.";return;}const b=$("plan-investigation");b.disabled=true;b.textContent="Planning…";$("director-message").textContent="Preparing a plan against the live REA tool catalog…";$("investigation-plan").hidden=true;try{const result=await api("/api/investigations/plan",{method:"POST",body:JSON.stringify({prompt,model:$("investigation-model").value,maxSteps:Number($("investigation-steps").value),maxTokens:Number($("investigation-tokens").value)})});renderInvestigationPlan(result.plan);$("director-message").textContent="Plan generated. No tools have executed. Request approval for each step separately.";await refresh();}catch(error){$("director-message").textContent=error.message;}finally{b.disabled=false;b.textContent="Generate plan";}});
async function continueInvestigation(){if(!currentInvestigationId)return;const b=$("continue-investigation");if(b){b.disabled=true;b.textContent="Working…";}const controller=new AbortController();const stream=streamInvestigationEvents(currentInvestigationId,controller.signal).catch(error=>{if(error.name!=="AbortError")$("director-message").textContent=error.message;});try{const result=await api("/api/investigations/"+encodeURIComponent(currentInvestigationId)+"/continue",{method:"POST",body:JSON.stringify({})});renderSavedInvestigation(result.investigation,result.assistant,result.notice);await refresh();}catch(error){$("director-message").textContent=error.message;}finally{controller.abort();await stream;const next=$("continue-investigation");if(next){next.disabled=false;next.textContent="Continue investigation";}}}
async function streamInvestigationEvents(id,signal){try{const response=await fetch("/api/investigations/"+encodeURIComponent(id)+"/events",{headers:headers(),signal});if(!response.ok)return;const reader=response.body.getReader(),decoder=new TextDecoder();let pending="";while(true){const part=await reader.read();if(part.done)break;pending+=decoder.decode(part.value,{stream:true});const frames=pending.split("\n\n");pending=frames.pop()||"";for(const frame of frames){const line=frame.split("\n").find(v=>v.startsWith("data: "));if(line){try{$("director-message").textContent=JSON.parse(line.slice(6)).message;}catch{}}}}}catch(error){if(error.name!=="AbortError")throw error;}}
$("investigation-plan").addEventListener("click",async event=>{const cont=event.target.closest("#continue-investigation");if(cont){await continueInvestigation();return;}const approve=event.target.closest(".step-approval"),execute=event.target.closest(".step-execute");if(!approve&&!execute)return;const position=Number((approve||execute).dataset.position);const base="/api/investigations/"+encodeURIComponent(currentInvestigationId)+"/steps/"+position;try{if(approve){approve.disabled=true;approve.textContent="Requesting…";const result=await api(base+"/approval",{method:"POST",body:JSON.stringify({})});stepApprovalIds.set(position,result.approval.id);approve.textContent="Approval issued";$("step-feedback-"+position).textContent="One-time approval issued. Review the arguments, then execute.";const run=approve.parentElement.querySelector(".step-execute");run.disabled=false;return;}execute.disabled=true;execute.textContent="Executing…";const detail=await api("/api/investigations/"+encodeURIComponent(currentInvestigationId));const step=detail.investigation.steps[position];const approvalId=step.approval_id||stepApprovalIds.get(position);if(!approvalId)throw new Error("Request approval before execution.");if(!confirm("Execute this approved operation with these exact arguments?\n\n"+step.tool+"\n"+JSON.stringify(step.arguments,null,2)))return;await api(base+"/execute",{method:"POST",body:JSON.stringify({approvalId})});stepApprovalIds.delete(position);const updated=await api("/api/investigations/"+encodeURIComponent(currentInvestigationId));renderSavedInvestigation(updated.investigation);await refresh();}catch(error){$("director-message").textContent=error.message;}finally{if(approve){approve.disabled=false;if(approve.textContent==="Requesting…")approve.textContent="Request approval";}if(execute){execute.disabled=false;if(execute.textContent==="Executing…")execute.textContent="Execute approved step";}}});
loadInvestigationModels();
loadTools().then(refresh);setInterval(refresh,10000);
let checkedUpdateSha=null;
$("check-updates").addEventListener("click",async()=>{const b=$("check-updates"),s=$("update-status"),d=$("update-details");b.disabled=true;b.textContent="Checking…";s.textContent="Contacting GitHub and reading deployed commit…";d.hidden=true;checkedUpdateSha=null;try{const v=await api("/api/updates");checkedUpdateSha=v.latest;s.textContent=v.available?"An update is available.":"This deployment matches GitHub main.";d.hidden=false;d.textContent="Deployed: "+v.current.slice(0,12)+" · Latest main: "+v.latest.slice(0,12)+" · "+(v.author||"Unknown")+" · "+(v.date?new Date(v.date).toLocaleString():"Date unavailable")+" · "+v.commit; if(v.url){const a=document.createElement("a");a.href=v.url;a.target="_blank";a.rel="noopener noreferrer";a.textContent="View reviewed commit";d.append(document.createTextNode(" · "),a);} $("install-update").disabled=true;$("install-update").textContent="Install update (locked)";}catch(error){s.textContent="Update check failed: "+error.message;}finally{b.disabled=false;b.textContent="Check for updates";}});
