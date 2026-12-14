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

function renderInvestigationPlan(plan) {
  currentInvestigationId=plan.id;
  const container=$("investigation-plan"), esc=escapeHtml;
  container.hidden=false;
  container.innerHTML='<div class="plan-heading"><div><span class="eyebrow">REVIEWABLE PLAN · NOT EXECUTED</span><h4>'+esc(plan.title)+'</h4><p>'+esc(plan.objective)+'</p></div><span class="state warn">AWAITING REVIEW</span></div>'+
    (plan.assumptions.length?'<div class="plan-notes"><strong>Assumptions / blockers</strong><ul>'+plan.assumptions.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'')+
    (plan.risks.length?'<div class="plan-notes"><strong>Risks</strong><ul>'+plan.risks.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'')+
    '<div class="plan-steps">'+plan.steps.map((step,i)=>'<article class="plan-step"><div class="step-top"><strong>'+String(i+1)+'. '+esc(step.tool)+'</strong><span class="state '+(step.approvalRequired?'warn':'good')+'">'+(step.approvalRequired?'APPROVAL REQUIRED':'READ-ONLY')+'</span></div><p>'+esc(step.purpose)+'</p><small>Expected evidence: '+esc(step.expectedEvidence||'Not specified')+'</small><details><summary>Arguments and rationale</summary><pre>'+esc(JSON.stringify(step.arguments,null,2))+'</pre><p>'+esc(step.rationale)+'</p></details></article>').join('')+'</div>'+
    '<div class="plan-foot">Model: '+esc(plan.model)+' · Tokens: '+Number(plan.usage.totalTokens||0)+' · Plan ID: '+esc(plan.id)+'</div><button class="primary" id="continue-investigation">Continue investigation</button>';
}
$("plan-investigation").addEventListener("click",async()=>{
  const prompt=$("investigation-prompt").value.trim();
  if(!prompt){$("director-message").textContent="Describe what you want to investigate first.";return;}
  const button=$("plan-investigation");button.disabled=true;button.textContent="Planning…";
  $("director-message").textContent="Asking OpenRouter to prepare a plan against the live REA tool catalog…";
  $("investigation-plan").hidden=true;
  try{
    const result=await api("/api/investigations/plan",{method:"POST",body:JSON.stringify({prompt,model:$("investigation-model").value.trim(),maxSteps:Number($("investigation-steps").value),maxTokens:Number($("investigation-tokens").value)})});
    renderInvestigationPlan(result.plan);
    $("director-message").textContent="Plan generated and schema-validated. Nothing has been executed. Review each step before running operations through the approval workflow.";
    await refresh();
  }catch(error){$("director-message").textContent=error.message;}
  finally{button.disabled=false;button.textContent="Generate plan";}
});


async function streamInvestigationEvents(id,signal){const response=await fetch("/api/investigations/"+encodeURIComponent(id)+"/events",{headers:headers(),signal});if(!response.ok)throw new Error("Progress stream failed ("+response.status+")");const reader=response.body.getReader(),decoder=new TextDecoder();let pending="";while(true){const part=await reader.read();if(part.done)break;pending+=decoder.decode(part.value,{stream:true});const frames=pending.split("\n\n");pending=frames.pop()||"";for(const frame of frames){const line=frame.split("\n").find(value=>value.startsWith("data: "));if(!line)continue;try{const event=JSON.parse(line.slice(6));$("director-message").textContent=event.message;}catch{}}}}
async function continueInvestigation(){if(!currentInvestigationId)return;const button=$("continue-investigation");if(button){button.disabled=true;button.textContent="Working…";}const controller=new AbortController();const stream=streamInvestigationEvents(currentInvestigationId,controller.signal).catch(error=>{if(error.name!=="AbortError")$("director-message").textContent=error.message;});try{const result=await api("/api/investigations/"+encodeURIComponent(currentInvestigationId)+"/continue",{method:"POST",body:JSON.stringify({})});const item=result.investigation;const steps=item.steps||[];const esc=escapeHtml;$("investigation-plan").innerHTML='<div class="plan-heading"><div><span class="eyebrow">SAVED INVESTIGATION · '+esc(item.status.toUpperCase())+'</span><h4>'+esc(item.title)+'</h4><p>'+esc(result.assistant||result.notice||"Model turn complete")+'</p></div></div><div class="plan-steps">'+steps.map((step,index)=>'<article class="plan-step"><div class="step-top"><strong>'+String(index+1)+'. '+esc(step.tool)+'</strong><span class="state warn">'+esc(step.status.toUpperCase())+'</span></div><pre>'+esc(JSON.stringify(step.arguments,null,2))+'</pre>'+(step.status==="pending"||step.status==="awaiting_approval"?'<button class="secondary investigation-execute" data-position="'+index+'">Review and approve execution</button>':'')+(step.result?'<small>Result saved</small>':'')+'</article>').join("")+'</div><div class="plan-foot">Tokens '+item.used_tokens+'/'+item.max_tokens+' · Cost '+Number(item.used_cost_usd||0).toFixed(4)+'/'+Number(item.max_cost_usd).toFixed(2)+'</div>'+( ["cost_unverified","budget_exhausted","failed"].includes(item.status)?'<p class="plan-notes">Further model turns are disabled because this investigation is '+esc(item.status.replaceAll('_',' '))+'.</p>':'<button class="primary" id="continue-investigation">Continue investigation</button>');if(result.notice)$("director-message").textContent=result.notice; }catch(error){$("director-message").textContent=error.message;}finally{controller.abort();await stream;const next=$("continue-investigation");if(next)next.disabled=false;}}
$("investigation-plan").addEventListener("click",async(event)=>{const cont=event.target.closest("#continue-investigation");if(cont){await continueInvestigation();return;}const execute=event.target.closest(".investigation-execute");if(!execute||!currentInvestigationId)return;const position=Number(execute.dataset.position);try{const detail=await api("/api/investigations/"+encodeURIComponent(currentInvestigationId));const step=detail.investigation.steps[position];if(!step)return;const ok=confirm("Approve and execute this exact REA tool call?\n\n"+step.tool+"\n"+JSON.stringify(step.arguments,null,2));if(!ok)return;const approval=await api("/api/investigations/"+encodeURIComponent(currentInvestigationId)+"/steps/"+position+"/approval",{method:"POST",body:JSON.stringify({})});await api("/api/investigations/"+encodeURIComponent(currentInvestigationId)+"/steps/"+position+"/execute",{method:"POST",body:JSON.stringify({approvalId:approval.approval.id})});await continueInvestigation();}catch(error){$("director-message").textContent=error.message;}});

loadTools().then(refresh); setInterval(refresh, 10000);
