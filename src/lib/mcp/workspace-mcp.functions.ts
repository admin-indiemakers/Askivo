import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { McpAuditLogRow, McpScope, WorkspaceMcpTokenRow } from "./workspace-mcp.server";

export const listWorkspaceMcpTokensFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { workspaceId: string })
  .handler(async ({ context, data }): Promise<{ tokens: WorkspaceMcpTokenRow[]; migrationRequired?: boolean }> => {
    const { listWorkspaceMcpTokensServer } = await import("./workspace-mcp.server");
    return listWorkspaceMcpTokensServer(context.supabase, context.userId, data.workspaceId);
  });

export const createWorkspaceMcpTokenFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: unknown) =>
      input as {
        workspaceId: string;
        label: string;
        scopes?: McpScope[];
        expiresInDays?: number | null;
      },
  )
  .handler(async ({ context, data }) => {
    const { createWorkspaceMcpTokenServer } = await import("./workspace-mcp.server");
    return createWorkspaceMcpTokenServer(context.supabase, context.userId, data);
  });

export const revokeWorkspaceMcpTokenFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { workspaceId: string; tokenId: string })
  .handler(async ({ context, data }) => {
    const { revokeWorkspaceMcpTokenServer } = await import("./workspace-mcp.server");
    return revokeWorkspaceMcpTokenServer(
      context.supabase,
      context.userId,
      data.workspaceId,
      data.tokenId,
    );
  });

export const listWorkspaceMcpAuditLogsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { workspaceId: string })
  .handler(async ({ context, data }): Promise<{ logs: McpAuditLogRow[]; migrationRequired?: boolean }> => {
    const { listWorkspaceMcpAuditLogsServer } = await import("./workspace-mcp.server");
    return listWorkspaceMcpAuditLogsServer(context.supabase, context.userId, data.workspaceId);
  });
