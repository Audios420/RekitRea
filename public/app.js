const $ = (id) => document.getElementById(id);
let dashboardToken = sessionStorage.getItem("rea_dashboard_token") || "";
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
function renderEvents(items) {
  $("events").innerHTML = items.length ? items.slice(0, 12).map(e => '<div class="event"><i class="event-dot '+(e.level || "info")+'"></i><div><p>'+escapeHtml(e.message)+'</p><time>'+timeAgo(e.at)+'</time></div></div>').join("") : '<div class="empty">No activity recorded.</div>';
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
function renderJobs(items) {
  $("metric-jobs").textContent = items.length;
  $("jobs-table").innerHTML = items.length ? items.slice(0, 20).map(j => '<tr><td>'+escapeHtml(j.target)+'</td><td>'+escapeHtml(j.task.slice(0,75))+'</td><td>'+escapeHtml(j.model)+'</td><td><span class="state warn">'+escapeHtml(j.status.toUpperCase())+'</span></td><td>'+timeAgo(j.created_at)+'</td></tr>').join("") : '<tr><td colspan="5" class="empty">No jobs yet. Create an analysis to get started.</td></tr>';
}
async function refresh() {
  try {
    const [status, events, jobs] = await Promise.all([api("/api/status"), api("/api/events"), api("/api/jobs")]);
    $("connection").innerHTML = '<i style="background:#17d6a2"></i> Connected';
    $("health-pill").textContent = status.adapter === "not_connected" ? "DEGRADED" : "OPERATIONAL";
    $("health-pill").className = "status-pill " + (status.adapter === "not_connected" ? "" : "ok");
    $("health-score").textContent = status.adapter === "not_connected" ? "62" : "94";
    $("health-message").textContent = status.adapter === "not_connected" ? "Control plane online. REA execution adapter is not connected yet." : "Control plane online; REA adapter is configured but runtime connectivity must be verified.";
    $("api-state").textContent = "API online";
    $("rea-state").textContent = status.adapter === "not_connected" ? "Adapter offline" : "Configured / unverified";
    $("model-state").textContent = status.openrouter ? "Key configured" : "Not configured";
    $("metric-api").textContent = "ONLINE";
    $("metric-model").textContent = status.openrouter ? "READY*" : "OFFLINE";
    $("metric-uptime").textContent = status.uptime_seconds < 3600 ? Math.floor(status.uptime_seconds/60)+"m" : Math.floor(status.uptime_seconds/3600)+"h";
    $("integration-rea").textContent = status.adapter === "not_connected" ? "Not connected. Analysis execution is not enabled." : "Configured; verify the REA runtime before use.";
    $("state-rea").textContent = status.adapter === "not_connected" ? "NOT CONNECTED" : "UNVERIFIED";
    $("integration-model").textContent = status.openrouter ? "API key configured on server" : "API key not configured";
    $("state-model").textContent = status.openrouter ? "CONFIGURED" : "NOT CONFIGURED";
    renderEvents(events.events || []); renderJobs(jobs.jobs || []);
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
$("new-job").addEventListener("click", showModal);
$("close-modal").addEventListener("click", hideModal);
$("cancel-modal").addEventListener("click", hideModal);
$("refresh").addEventListener("click", refresh);
$("job-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = new FormData(e.currentTarget);
  const button = e.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true; button.textContent = "Queueing…";
  try {
    await api("/api/jobs", { method: "POST", body: JSON.stringify({ target: form.get("target"), task: form.get("task"), model: form.get("model") }) });
    $("form-message").textContent = "Job added to the local queue.";
    e.currentTarget.reset(); await refresh(); setTimeout(hideModal, 900);
  } catch (error) { $("form-message").textContent = error.message; }
  finally { button.disabled = false; button.textContent = "Queue analysis"; }
});
refresh(); setInterval(refresh, 10000);
