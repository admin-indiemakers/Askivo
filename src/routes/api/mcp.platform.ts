import { createFileRoute } from "@tanstack/react-router";
import {
  buildPlatformMcpOpenApiSpec,
  callPlatformMcpTool,
  listPlatformMcpTools,
  resolvePlatformMcpContextFromBearer,
} from "@/lib/mcp/platform-mcp.server";

function extractToken(request: Request): string {
  const auth = request.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  const h = request.headers.get("x-askivo-mcp-token")?.trim();
  if (h) return h;
  try {
    return new URL(request.url).searchParams.get("token")?.trim() || "";
  } catch {
    return "";
  }
}

function jsonRpcError(id: unknown, code: number, message: string, status = 200) {
  return Response.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, { status });
}

async function handleGet({ request }: { request: Request }) {
  const url = new URL(request.url);
  if (url.searchParams.get("openapi") === "1") {
    return Response.json(buildPlatformMcpOpenApiSpec(url.origin));
  }
  return Response.json({
    name: "Askivo Super Admin Platform MCP",
    version: "1.0.0",
    protocolVersion: "2025-03-26",
    transport: "streamable-http",
    openApiUrl: `${url.origin}/api/mcp/platform?openapi=1`,
  });
}

async function handlePost({ request }: { request: Request }) {
  const token = extractToken(request);
  if (!token) {
    return Response.json(
      { error: "Missing Authorization: Bearer <askivo_pmcp_token> header or ?token=." },
      { status: 401 },
    );
  }

  const clientName =
    request.headers.get("x-mcp-client") ||
    request.headers.get("user-agent")?.split("/")[0]?.slice(0, 40) ||
    "mcp";

  const url = new URL(request.url);
  const restToolName = url.searchParams.get("tool");

  if (restToolName) {
    try {
      const ctx = await resolvePlatformMcpContextFromBearer(token, clientName);
      const args = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
      const output = await callPlatformMcpTool(ctx, restToolName, args);
      return Response.json({ ok: true, result: output });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Platform MCP action failed.";
      return Response.json({ ok: false, error: msg }, { status: 400 });
    }
  }

  let rpc: { jsonrpc?: string; id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    rpc = (await request.json()) as typeof rpc;
  } catch {
    return jsonRpcError(null, -32700, "Invalid JSON payload.", 400);
  }

  const id = rpc.id ?? null;
  const method = rpc.method || "";

  if (method === "notifications/initialized") {
    return new Response(null, { status: 204 });
  }

  let ctx;
  try {
    ctx = await resolvePlatformMcpContextFromBearer(token, clientName);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unauthorized Platform MCP token.";
    return jsonRpcError(id, -32001, msg, 401);
  }

  if (method === "ping") {
    return Response.json({ jsonrpc: "2.0", id, result: {} });
  }

  if (method === "initialize") {
    return Response.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: "askivo-platform-super-admin",
          title: "Askivo Super Admin Platform MCP",
          version: "1.0.0",
        },
        instructions: `Connected to Askivo Platform Control Center as Super Admin (${ctx.email}). You have platform-wide governance tools across all tenants. Always pass confirm: true when creating a workspace.`,
      },
    });
  }

  if (method === "tools/list") {
    return Response.json({
      jsonrpc: "2.0",
      id,
      result: { tools: listPlatformMcpTools() },
    });
  }

  if (method === "tools/call") {
    const params = rpc.params || {};
    const toolName = String(params["name"] || "");
    const args = (params["arguments"] as Record<string, unknown>) || {};
    try {
      const output = await callPlatformMcpTool(ctx, toolName, args);
      return Response.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Tool execution failed.";
      return Response.json({
        jsonrpc: "2.0",
        id,
        result: { isError: true, content: [{ type: "text", text: msg }] },
      });
    }
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`, 404);
}

export const Route = createFileRoute("/api/mcp/platform")({
  server: { handlers: { GET: handleGet, POST: handlePost } },
});
