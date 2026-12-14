const $ = (id) => document.getElementById(id);
let dashboardToken = sessionStorage.getItem("rea_dashboard_token") || "";
let reaTools = [];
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
loadTools().then(refresh); setInterval(refresh, 10000);
