import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { useStore } from "@/lib/store";
import { SuperAdminShell } from "@/components/nexus/super-admin-shell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/super-admin")({
  ssr: false,
  component: SuperAdminLayout,
});

function SuperAdminLayout() {
  const { state } = useStore();

  if (!state.loaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF6EE]">
        <div className="text-center space-y-2">
          <div className="mx-auto size-6 animate-spin rounded-full border-2 border-[#008080] border-t-transparent" />
          <p className="text-xs text-[#6B7280]">Verifying Platform Super Admin authorization…</p>
        </div>
      </div>
    );
  }

  const isAllowed =
    state.platformRole === "super_admin" || state.platformRole === "support_admin";

  if (!isAllowed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF6EE] px-4">
        <div className="max-w-md rounded-[28px] border border-[#E6E0D4] bg-white p-8 text-center space-y-4 shadow-sm">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-rose-50 border border-rose-200 text-rose-600">
            <ShieldAlert className="size-7" />
          </div>
          <h1 className="text-xl font-extrabold text-[#171717]">Super Admin Access Required</h1>
          <p className="text-xs text-[#6B7280] leading-relaxed">
            Platform governance is strictly isolated from company workspace administrator roles. Only authorized Askivo Platform Super Admins can access this area.
          </p>
          <Button asChild className="rounded-full bg-[#008080] hover:bg-[#006666] text-white">
            <Link to="/">
              <ArrowLeft className="size-4 mr-1.5" />
              Return to Company Workspace
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <SuperAdminShell>
      <Outlet />
    </SuperAdminShell>
  );
}
