import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, AlertCircle, ArrowRight, LogOut, ShieldCheck, Building2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { acceptInvitationFn, getInvitationPreviewFn } from "@/lib/saas.functions";
import { ROLE_LABEL } from "@/lib/permissions";
import type { Role } from "@/lib/db-map";
import { Button } from "@/components/ui/button";
import askivoMark from "@/assets/askivo-mark.png";

export const Route = createFileRoute("/invite")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    token: typeof s["token"] === "string" ? s["token"] : "",
  }),
  head: () => ({
    meta: [{ title: "Accept Workspace Invitation · Askivo" }],
  }),
  component: InviteAcceptPage,
});

interface PreviewState {
  valid: boolean;
  reason?: string;
  workspaceId?: string;
  workspaceName?: string;
  companyName?: string;
  workspaceSlug?: string;
  logoUrl?: string | null;
  email?: string;
  name?: string;
  role?: Role;
  expiresAt?: string;
}

function InviteAcceptPage() {
  const { token } = Route.useSearch();
  const navigate = useNavigate();
  const getPreview = useServerFn(getInvitationPreviewFn);
  const acceptInvite = useServerFn(acceptInvitationFn);

  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [{ data: userData }, prev] = await Promise.all([
          supabase.auth.getUser(),
          token
            ? getPreview({ data: { token } })
            : Promise.resolve({ valid: false, reason: "Missing invitation token." }),
        ]);
        if (!active) return;
        setCurrentUserEmail(userData.user?.email ?? null);
        setPreview(prev as PreviewState);
      } catch (err) {
        if (!active) return;
        setPreview({
          valid: false,
          reason: (err as Error)?.message || "Unable to verify invitation.",
        });
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [token, getPreview]);

  const handleAccept = async () => {
    if (!token) return;
    setAccepting(true);
    try {
      const res = await acceptInvite({ data: { token } });
      if (typeof window !== "undefined" && res?.workspaceId) {
        localStorage.setItem("askivo_active_workspace_id", res.workspaceId);
      }
      toast.success(
        `Welcome to ${preview?.companyName || preview?.workspaceName || "your workspace"}!`,
      );
      window.location.assign("/");
    } catch (err) {
      toast.error((err as Error)?.message || "Could not accept invitation.");
      setAccepting(false);
    }
  };

  const handleSwitchAccount = async () => {
    await supabase.auth.signOut();
    void navigate({
      to: "/auth",
      search: {
        mode: "in",
        email: preview?.email,
        name: preview?.name,
        invite: token,
      },
    });
  };

  const emailMismatch =
    Boolean(currentUserEmail) &&
    Boolean(preview?.email) &&
    currentUserEmail!.toLowerCase() !== preview!.email!.toLowerCase();

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF6EE] px-4 py-10">
      <div className="w-full max-w-md rounded-[28px] border border-[#E6E0D4] bg-white p-7 shadow-sm space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src={askivoMark} alt="Askivo" className="size-8 rounded-lg object-contain" />
            <div>
              <p className="text-sm font-bold tracking-tight text-[#171717]">ASKIVO</p>
              <p className="text-[11px] text-[#6B7280]">Workspace Invitation</p>
            </div>
          </div>
          {preview?.valid && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#008080]/10 px-2.5 py-1 text-[11px] font-medium text-[#008080]">
              <ShieldCheck className="size-3.5" />
              Verified Invite
            </span>
          )}
        </div>

        {loading ? (
          <div className="py-10 text-center space-y-2">
            <div className="mx-auto size-7 animate-spin rounded-full border-2 border-[#008080] border-t-transparent" />
            <p className="text-xs text-[#6B7280]">Verifying invitation token…</p>
          </div>
        ) : !preview?.valid ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5 space-y-3 text-center">
            <AlertCircle className="mx-auto size-7 text-rose-600" />
            <div>
              <h1 className="text-base font-semibold text-[#171717]">
                Invitation Unavailable
              </h1>
              <p className="mt-1 text-xs text-rose-700">
                {preview?.reason || "This invitation link is invalid, expired, or has been revoked."}
              </p>
            </div>
            <div className="pt-1 flex justify-center gap-2">
              <Button asChild variant="outline" size="sm" className="rounded-full">
                <Link to="/auth">Go to Sign In</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-2xl border border-[#EAE4D9] bg-[#FAF8F5] p-4 space-y-3">
              <div className="flex items-center gap-3">
                {preview.logoUrl ? (
                  <img
                    src={preview.logoUrl}
                    alt={preview.companyName || "Workspace"}
                    className="size-11 rounded-xl border border-[#EAE4D9] bg-white object-cover"
                  />
                ) : (
                  <div className="flex size-11 items-center justify-center rounded-xl bg-[#008080]/10 text-[#008080]">
                    <Building2 className="size-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-base font-bold text-[#171717] truncate">
                    {preview.companyName || preview.workspaceName || "Askivo Workspace"}
                  </h1>
                  <p className="text-xs text-[#6B7280] truncate">
                    Workspace: {preview.workspaceName}
                    {preview.workspaceSlug ? ` · ${preview.workspaceSlug}` : ""}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-[#EAE4D9] pt-3 text-xs">
                <div>
                  <span className="text-[11px] text-[#6B7280]">Invited Email</span>
                  <p className="font-medium text-[#171717] truncate">{preview.email}</p>
                </div>
                <div>
                  <span className="text-[11px] text-[#6B7280]">Assigned Role</span>
                  <p className="font-medium text-[#008080]">
                    {preview.role ? ROLE_LABEL[preview.role] || preview.role : "Team Member"}
                  </p>
                </div>
              </div>
              {preview.expiresAt && (
                <p className="text-[11px] text-[#6B7280]">
                  Expires {new Date(preview.expiresAt).toLocaleString()}
                </p>
              )}
            </div>

            {currentUserEmail ? (
              emailMismatch ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    You’re currently signed in as <b>{currentUserEmail}</b>, while this invitation
                    was issued for <b>{preview.email}</b>. Sign out to continue with the invited
                    email, or ask your admin to send an invite to your signed-in address.
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full rounded-full"
                    onClick={() => void handleSwitchAccount()}
                  >
                    <LogOut className="mr-1.5 size-4" />
                    Sign out &amp; switch to {preview.email}
                  </Button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900">
                    <CheckCircle2 className="size-4 text-emerald-600 shrink-0" />
                    <span>
                      Signed in as <b>{currentUserEmail}</b>
                    </span>
                  </div>
                  <Button
                    type="button"
                    className="w-full rounded-full bg-[#008080] hover:bg-[#006666] text-white"
                    disabled={accepting}
                    onClick={() => void handleAccept()}
                  >
                    {accepting ? "Joining workspace…" : "Accept Invitation & Enter Workspace"}
                    <ArrowRight className="ml-1.5 size-4" />
                  </Button>
                </div>
              )
            ) : (
              <div className="space-y-2.5">
                <Button
                  type="button"
                  className="w-full rounded-full bg-[#008080] hover:bg-[#006666] text-white"
                  onClick={() =>
                    void navigate({
                      to: "/auth",
                      search: {
                        mode: "up",
                        email: preview.email,
                        name: preview.name,
                        invite: token,
                      },
                    })
                  }
                >
                  Create Account &amp; Accept
                  <ArrowRight className="ml-1.5 size-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full rounded-full"
                  onClick={() =>
                    void navigate({
                      to: "/auth",
                      search: {
                        mode: "in",
                        email: preview.email,
                        invite: token,
                      },
                    })
                  }
                >
                  Already have an account? Sign In
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
