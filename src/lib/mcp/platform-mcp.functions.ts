import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const listPlatformMcpTokensFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listPlatformMcpTokensServer } = await import("./platform-mcp.server");
    return listPlatformMcpTokensServer(context.supabase, context.userId);
  });

export const createPlatformMcpTokenFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { label: string; expiresInDays?: number | null })
  .handler(async ({ context, data }) => {
    const { createPlatformMcpTokenServer } = await import("./platform-mcp.server");
    return createPlatformMcpTokenServer(context.supabase, context.userId, data);
  });

export const revokePlatformMcpTokenFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => input as { tokenId: string })
  .handler(async ({ context, data }) => {
    const { revokePlatformMcpTokenServer } = await import("./platform-mcp.server");
    return revokePlatformMcpTokenServer(context.supabase, context.userId, data.tokenId);
  });
