import { createFileRoute } from "@tanstack/react-router";
import {
  buildMcpOpenApiSpec,
  callWorkspaceMcpTool,
  listAllowedMcpTools,
  resolveMcpContextFromBearer,
} from "@/lib/mcp/workspace-mcp.server";

function extractBearerToken(request: Request): string {
  const auth = request.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  const headerToken = request.headers.get("x-askivo-mcp-token")?.trim();
  if (headerToken) return headerToken;
  try {
    return new URL(request.url).searchParams.get("token")?.trim() || "";
  } catch {
    return "";
  }
}

function jsonRpcError(id: unknown, code: number, message: string, status = 200) {
  return Response.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      error: { code, message },
    },
    { status },
  );
}

async function handleGet({ request }: { request: Request }) {
  const url = new URL(request.url);
  if (url.searchParams.get("openapi") === "1") {
    return Response.json(buildMcpOpenApiSpec(url.origin));
  }
  return Response.json({
    name: "Askivo Workspace MCP",
    version: "1.0.0",
    protocolVersion: "2025-03-26",
    transport: "streamable-http",
    openApiUrl: `${url.origin}/api/mcp?openapi=1`,
  });
}

async function handlePost({ request }: { request: Request }) {
  const token = extractBearerToken(request);
  if (!token) {
    return Response.json(
      { error: "Missing Authorization: Bearer <askivo_mcp_token> header." },
      { status: 401 },
    );
  }

  const clientName =
    request.headers.get("x-mcp-client") ||
    request.headers.get("user-agent")?.split("/")[0]?.slice(0, 40) ||
    "mcp";

  const url = new URL(request.url);
  const restToolName = url.searchParams.get("tool");

  // 1. ChatGPT Custom GPT / REST Action mode: POST /api/mcp?tool=<name>
  if (restToolName) {
    try {
      const ctx = await resolveMcpContextFromBearer(token, clientName);
      const args = ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
      const output = await callWorkspaceMcpTool(ctx, restToolName, args);
      return Response.json({ ok: true, result: output });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "MCP action failed.";
      const status = msg.toLowerCase().includes("permission denied") ? 403 : 400;
      return Response.json({ ok: false, error: msg }, { status });
    }
  }

  // 2. Standard MCP Streamable HTTP JSON-RPC 2.0 mode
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
    ctx = await resolveMcpContextFromBearer(token, clientName);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unauthorized MCP token.";
    return jsonRpcError(id, -32001, msg, 401);
  }

  if (method === "ping") {
    return Response.json({ jsonrpc: "2.0", id, result: {} });
  }

  if (method === "initialize") {
    const allowedNames = listAllowedMcpTools(ctx).map((t) => t.name);
    const blocked: string[] = [];
    if (!allowedNames.includes("create_project")) blocked.push("create_project");
    if (!allowedNames.includes("update_project")) blocked.push("update_project");
    if (!allowedNames.includes("delete_project")) blocked.push("delete_project");
    if (!allowedNames.includes("add_team_member")) blocked.push("add_team_member");
    if (!allowedNames.includes("delete_member")) blocked.push("delete_member");

    return Response.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: `askivo-${ctx.workspaceId}`,
          title: `${ctx.workspaceName} MCP`,
          version: "1.0.0",
        },
        instructions: `Connected to Askivo workspace "${ctx.workspaceName}" as role "${ctx.role}". Allowed tools: ${allowedNames.join(", ")}.${
          blocked.length > 0
            ? ` Blocked for your role (${ctx.role}): ${blocked.join(", ")}. If the user asks to perform a blocked action (such as creating a project), clearly inform them that their "${ctx.role}" role does not have permission and do NOT attempt to open a browser or bypass via the web UI.`
            : ""
        }`,
      },
    });
  }

  if (method === "tools/list") {
    return Response.json({
      jsonrpc: "2.0",
      id,
      result: {
        tools: listAllowedMcpTools(ctx),
      },
    });
  }

  if (method === "tools/call") {
    const params = rpc.params || {};
    const toolName = String(params["name"] || "");
    const args = (params["arguments"] as Record<string, unknown>) || {};
    try {
      const output = await callWorkspaceMcpTool(ctx, toolName, args);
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
        result: {
          isError: true,
          content: [{ type: "text", text: msg }],
        },
      });
    }
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`, 404);
}

export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: {
      GET: handleGet,
      POST: handlePost,
    },
  },
});
