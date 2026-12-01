import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/workspace/$slug")({
  head: () => ({
    meta: [{ title: "Switching Workspace · Askivo" }],
  }),
  component: WorkspaceSlugEntry,
});

function WorkspaceSlugEntry() {
  const { slug } = Route.useParams();
  const navigate = useNavigate();
  const { state, ui } = useStore();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!state.loaded) return;
    const match = (state.workspaces ?? []).find(
      (w) => w.slug === slug || w.workspaceId === slug,
    );
    if (!match) {
      setError(`You do not have access to workspace "${slug}".`);
      return;
    }
    let active = true;
    void (async () => {
      try {
        if (state.workspaceId !== match.workspaceId) {
          await ui.switchWorkspace(match.workspaceId);
        }
        if (active) {
          void navigate({ to: "/", replace: true });
        }
      } catch (err) {
        if (active) {
          setError((err as Error)?.message || "Unable to open workspace.");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [slug, state.loaded, state.workspaces, state.workspaceId, ui, navigate]);

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="max-w-md rounded-2xl border border-[#EAE4D9] bg-white p-6 text-center space-y-3 shadow-xs">
          <AlertCircle className="mx-auto size-7 text-amber-600" />
          <h1 className="text-base font-semibold text-[#171717]">Workspace Unavailable</h1>
          <p className="text-xs text-[#6B7280]">{error}</p>
          <Button asChild size="sm" className="rounded-full bg-[#008080] text-white">
            <Link to="/">Return to Active Workspace</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 items-center justify-center p-8">
      <div className="text-center space-y-2">
        <div className="mx-auto size-6 animate-spin rounded-full border-2 border-[#008080] border-t-transparent" />
        <p className="text-xs text-[#6B7280]">Opening workspace {slug}…</p>
      </div>
    </div>
  );
}
