import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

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
  if (events.length > 80) events.pop();
}
event("system", "REA Control Center API started", "success");
event("integration", process.env.REA_ADAPTER_ENABLED === "true" ? "REA adapter marked enabled; verify runtime connectivity" : "REA adapter not connected — dashboard running in control-plane mode", "warning");

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}
function authorized(req) {
  if (!token) return process.env.NODE_ENV !== "production";
  const supplied = req.headers.authorization || "";
  const candidate = supplied.startsWith("Bearer ") ? supplied.slice(7) : "";
  return candidate.length === token.length && crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(token));
}
async function body(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 64_000) throw new Error("Request body too large");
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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  if (url.pathname.startsWith("/api/")) {
    if (["POST", "PATCH", "DELETE"].includes(req.method) && !authorized(req)) return send(res, 401, { error: "Unauthorized" });
    try {
      if (req.method === "GET" && url.pathname === "/api/health") {
        return send(res, 200, { ok: true, service: "rea-control-center", uptime_seconds: Math.floor((Date.now() - startedAt) / 1000), timestamp: new Date().toISOString() });
      }
      if (req.method === "GET" && url.pathname === "/api/status") {
        return send(res, 200, { service: "online", adapter: process.env.REA_ADAPTER_ENABLED === "true" ? "configured_unverified" : "not_connected", openrouter: Boolean(process.env.OPENROUTER_API_KEY), jobs: jobs.length, uptime_seconds: Math.floor((Date.now() - startedAt) / 1000) });
      }
      if (req.method === "GET" && url.pathname === "/api/jobs") return send(res, 200, { jobs });
      if (req.method === "GET" && url.pathname === "/api/events") return send(res, 200, { events });
      if (req.method === "GET" && url.pathname === "/api/models") {
        const result = await openRouterModels();
        return send(res, result.connected ? 200 : 503, result);
      }
      if (req.method === "POST" && url.pathname === "/api/jobs") {
        const input = await body(req);
        const target = String(input.target || "").trim();
        const task = String(input.task || "").trim();
        if (!target || !task) return send(res, 400, { error: "Both target and task are required" });
        if (target.length > 500 || task.length > 5000) return send(res, 400, { error: "Input exceeds allowed length" });
        const job = { id: crypto.randomUUID(), target, task, model: String(input.model || "openrouter/auto"), status: "queued", created_at: new Date().toISOString(), note: "Queued locally. Connect the REA adapter before expecting execution." };
        jobs.unshift(job);
        event("job", "Job queued for " + target, "warning");
        return send(res, 202, { job });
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
      return send(res, 400, { error: error.message || "Request failed" });
    }
  }

  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  const requested = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
  const safe = normalize(requested).replace(/^([.][.][/\\])+/, "");
  const file = join(publicDir, safe);
  if (!file.startsWith(publicDir)) { res.writeHead(403); return res.end(); }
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
process.on("SIGTERM", () => server.close(() => process.exit(0)));
