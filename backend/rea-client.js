import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

let clientPromise;
let connectedClient;

const SAFE_CHILD_ENV = [
  "PATH", "HOME", "TMPDIR", "TMP", "TEMP", "LANG", "LC_ALL",
  "SystemRoot", "WINDIR", "APPDATA", "LOCALAPPDATA", "USERPROFILE"
];
const NEVER_FORWARD = new Set([
  "DASHBOARD_TOKEN",
  "OPENROUTER_API_KEY",
  "OPENROUTER_BASE_URL",
  "OPENROUTER_SITE_URL",
  "OPENROUTER_APP_NAME"
]);

function childEnvironment() {
  // Provider credentials are opt-in, by exact variable name. Never pass the
  // dashboard's complete environment to an analysis subprocess.
  const requested = (process.env.REA_CHILD_ENV_ALLOWLIST || "")
    .split(",").map((name) => name.trim()).filter(Boolean);
  const allowed = new Set([...SAFE_CHILD_ENV, ...requested]);
  const env = {};
  for (const name of allowed) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || NEVER_FORWARD.has(name)) continue;
    const value = process.env[name];
    if (typeof value === "string") env[name] = value;
  }
  return env;
}

function reaCommand() {
  const command = process.env.REA_MCP_COMMAND || "npx";
  const args = process.env.REA_MCP_ARGS
    ? JSON.parse(process.env.REA_MCP_ARGS)
    : ["--yes", "rea-agents@7.0.0", "mcp"];
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== "string")) {
    throw new Error("REA_MCP_ARGS must be a JSON array of strings");
  }
  return { command, args };
}

export async function getReaClient() {
  if (connectedClient) return connectedClient;
  if (!clientPromise) {
    clientPromise = (async () => {
      const { command, args } = reaCommand();
      const transport = new StdioClientTransport({
        command,
        args,
        env: childEnvironment()
      });
      const client = new Client(
        { name: "rekit-rea-control-center", version: "0.3.0" },
        { versionNegotiation: { mode: "auto" } }
      );
      transport.onerror = (error) => {
        console.error("[rea-mcp] transport error:", error.message);
        connectedClient = undefined;
        clientPromise = undefined;
      };
      transport.onclose = () => {
        connectedClient = undefined;
        clientPromise = undefined;
      };
      await client.connect(transport);
      connectedClient = client;
      return client;
    })().catch((error) => {
      clientPromise = undefined;
      connectedClient = undefined;
      throw error;
    });
  }
  return clientPromise;
}

export async function listReaTools() {
  const client = await getReaClient();
  return client.listTools();
}

export async function callReaTool(name, args) {
  const client = await getReaClient();
  return client.callTool({ name, arguments: args || {} });
}

export async function closeReaClient() {
  if (!connectedClient) return;
  const client = connectedClient;
  connectedClient = undefined;
  clientPromise = undefined;
  await client.close();
}
