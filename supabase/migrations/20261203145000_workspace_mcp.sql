-- Per-workspace MCP access tokens and audit logs
CREATE TABLE IF NOT EXISTS public.workspace_mcp_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  label text NOT NULL,
  token_prefix text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT ARRAY['read']::text[],
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  expires_at timestamptz NULL,
  last_used_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspace_mcp_tokens_ws_status
  ON public.workspace_mcp_tokens (workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_workspace_mcp_tokens_user_ws
  ON public.workspace_mcp_tokens (user_id, workspace_id);

ALTER TABLE public.workspace_mcp_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own workspace MCP tokens" ON public.workspace_mcp_tokens;
CREATE POLICY "Users manage own workspace MCP tokens"
  ON public.workspace_mcp_tokens
  FOR ALL
  TO authenticated
  USING (
    user_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.workspace_memberships wm
      WHERE wm.workspace_id = workspace_mcp_tokens.workspace_id
        AND wm.user_id = (select auth.uid())
        AND wm.role = 'admin'
        AND wm.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.platform_admins pa
      WHERE pa.user_id = (select auth.uid())
        AND pa.status = 'active'
    )
  )
  WITH CHECK (
    user_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.workspace_memberships wm
      WHERE wm.workspace_id = workspace_mcp_tokens.workspace_id
        AND wm.user_id = (select auth.uid())
        AND wm.role = 'admin'
        AND wm.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.platform_admins pa
      WHERE pa.user_id = (select auth.uid())
        AND pa.status = 'active'
    )
  );

CREATE TABLE IF NOT EXISTS public.mcp_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  token_id uuid NULL REFERENCES public.workspace_mcp_tokens(id) ON DELETE SET NULL,
  client_name text NOT NULL DEFAULT 'mcp',
  tool_name text NOT NULL,
  args jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('success', 'denied', 'error')),
  error_message text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_ws_created
  ON public.mcp_audit_logs (workspace_id, created_at DESC);

ALTER TABLE public.mcp_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Workspace admins view MCP audit logs" ON public.mcp_audit_logs;
CREATE POLICY "Workspace admins view MCP audit logs"
  ON public.mcp_audit_logs
  FOR SELECT
  TO authenticated
  USING (
    user_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.workspace_memberships wm
      WHERE wm.workspace_id = mcp_audit_logs.workspace_id
        AND wm.user_id = (select auth.uid())
        AND wm.role = 'admin'
        AND wm.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.platform_admins pa
      WHERE pa.user_id = (select auth.uid())
        AND pa.status = 'active'
    )
  );
