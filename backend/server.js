import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { listReaTools, callReaTool, closeReaClient } from "./rea-client.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const publicDir = join(root, "public");
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);
const token = process.env.DASHBOARD_TOKEN || "";
const jobs = [];
const events = [];
const startedAt = Date.now();
const mime = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };

function event(type, message, level = "info") {
  events.unshift({ id: crypto.randomUUID(), type, message, level, at: new Date().toISOString() });
  if (events.length > 100) events.pop();
}
event("system", "REA Control Center API started", "success");
event("integration", "REA MCP connection will initialize on first request", "info");

function send(res, status, data, headers = {}) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(data));
}
function authorized(req) {
  if (!token) return process.env.NODE_ENV !== "production";
  const supplied = req.headers.authorization || "";
  const candidate = supplied.startsWith("Bearer ") ? supplied.slice(7) : "";
  const a = Buffer.from(candidate);
  const b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
async function body(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 128_000) throw new Error("Request body too large");
  }
  return raw ? JSON.parse(raw) : {};
}
async function openRouterModels() {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return { connected: false, models: [], message: "OPENROUTER_API_KEY is not configured" };
  const response = await fetch((process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1") + "/models", { headers: { Authorization: "Bearer " + key } });
  if (!response.ok) return { connected: false, models: [], message: "OpenRouter returned HTTP " + response.status };
  const data = await response.json();
  return { connected: true, models: (data.data || []).slice(0, 100).map(m => ({ id: m.id, name: m.name || m.id, context_length: m.context_length })) };
}
async function reaCatalog() {
  const result = await listReaTools();
  return (result.tools || []).map(tool => ({
    name: tool.name,
    description: tool.description || "",
    inputSchema: tool.inputSchema || { type: "object", properties: {} },
    annotations: tool.annotations || {}
  }));
}
function publicJob(job) {
  return { ...job };
}
async function executeJob(job) {
  job.status = "running";
  job.started_at = new Date().toISOString();
  event("job", "REA tool started: " + job.tool, "info");
  try {
    const result = await callReaTool(job.tool, job.arguments);
    job.result = result;
    job.status = result?.isError ? "failed" : "completed";
    job.finished_at = new Date().toISOString();
    event("job", "REA tool " + job.status + ": " + job.tool, job.status === "completed" ? "success" : "warning");
  } catch (error) {
    job.status = "failed";
    job.error = error.message || "REA tool call failed";
    job.finished_at = new Date().toISOString();
    event("job", "REA tool failed: " + job.error, "warning");
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  if (url.pathname.startsWith("/api/")) {
    if (url.pathname !== "/api/health" && !authorized(req)) return send(res, 401, { error: "Unauthorized" });
    try {
      if (req.method === "GET" && url.pathname === "/api/health") {
        return send(res, 200, { ok: true, service: "rea-control-center", uptime_seconds: Math.floor((Date.now() - startedAt) / 1000), timestamp: new Date().toISOString() });
      }
      if (req.method === "GET" && url.pathname === "/api/status") {
        let rea = { connected: false, tools: 0, error: null };
        try { const tools = await reaCatalog(); rea = { connected: true, tools: tools.length, error: null }; }
        catch (error) { rea.error = error.message || "Unable to connect to REA"; }
        return send(res, 200, { service: "online", adapter: rea.connected ? "connected" : "disconnected", rea, openrouter: Boolean(process.env.OPENROUTER_API_KEY), jobs: jobs.length, uptime_seconds: Math.floor((Date.now() - startedAt) / 1000) });
      }
      if (req.method === "GET" && url.pathname === "/api/rea/tools") {
        const tools = await reaCatalog();
        return send(res, 200, { connected: true, tools });
      }
      if (req.method === "GET" && url.pathname === "/api/jobs") return send(res, 200, { jobs: jobs.map(publicJob) });
      if (req.method === "GET" && url.pathname === "/api/events") return send(res, 200, { events });
      if (req.method === "GET" && url.pathname === "/api/models") {
        const result = await openRouterModels();
        return send(res, result.connected ? 200 : 503, result);
      }
      if (req.method === "POST" && url.pathname === "/api/jobs") {
        const input = await body(req);
        const toolName = String(input.tool || "").trim();
        const args = input.arguments ?? {};
        if (!toolName || !args || typeof args !== "object" || Array.isArray(args)) return send(res, 400, { error: "Select a REA tool and provide a JSON object of arguments" });
        const tools = await reaCatalog();
        const selected = tools.find(tool => tool.name === toolName);
        if (!selected) return send(res, 400, { error: "Unknown REA tool. Refresh the tool catalog and select an advertised tool." });
        const readOnly = selected.annotations.readOnlyHint === true;
        const destructive = selected.annotations.destructiveHint === true;
        if ((!readOnly || destructive) && input.confirmNonReadOnly !== true) {
          return send(res, 409, { needs_confirmation: true, error: "This tool is not explicitly marked read-only. Confirm the operation before running it.", tool: selected.name });
        }
        const job = {
          id: crypto.randomUUID(),
          tool: toolName,
          arguments: args,
          status: "queued",
          created_at: new Date().toISOString(),
          result: null,
          error: null
        };
        jobs.unshift(job);
        if (jobs.length > 50) jobs.pop();
        event("job", "REA tool queued: " + toolName, "warning");
        void executeJob(job);
        return send(res, 202, { job: publicJob(job) });
      }
      if (req.method === "POST" && url.pathname === "/api/openrouter/test") {
        const input = await body(req);
        if (!process.env.OPENROUTER_API_KEY) return send(res, 503, { error: "OpenRouter API key is not configured on the server" });
        const response = await fetch((process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1") + "/chat/completions", {
          method: "POST",
          headers: { Authorization: "Bearer " + process.env.OPENROUTER_API_KEY, "Content-Type": "application/json", "HTTP-Referer": process.env.OPENROUTER_SITE_URL || "https://rea.rekit.tech", "X-Title": process.env.OPENROUTER_APP_NAME || "REA Control Center" },
          body: JSON.stringify({ model: String(input.model || "openrouter/auto"), messages: [{ role: "user", content: "Reply with exactly: OpenRouter connection successful." }], max_tokens: 30 })
        });
        const data = await response.json();
        return send(res, response.status, response.ok ? { ok: true, reply: data.choices?.[0]?.message?.content || "Connected" } : { ok: false, error: data.error?.message || "OpenRouter request failed" });
      }
      return send(res, 404, { error: "API route not found" });
    } catch (error) {
      return send(res, 502, { error: error.message || "Request failed" });
    }
  }

  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  const requested = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
  const file = resolve(publicDir, requested);
  const rel = relative(publicDir, file);
  if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) { res.writeHead(403); return res.end(); }
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream", "cache-control": "no-cache" });
    res.end(req.method === "HEAD" ? undefined : data);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  }
});

server.listen(port, host, () => console.log("REA Control Center listening on http://" + host + ":" + port));
process.on("SIGTERM", async () => { await closeReaClient().catch(() => {}); server.close(() => process.exit(0)); });
