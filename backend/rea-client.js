import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

let clientPromise;
let connectedClient;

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
        env: Object.fromEntries(
          Object.entries(process.env).filter(([, value]) => typeof value === "string")
        )
      });
      const client = new Client(
        { name: "rekit-rea-control-center", version: "0.2.0" },
        { capabilities: {} }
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
