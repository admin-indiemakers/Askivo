import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save, Settings } from "lucide-react";
import { toast } from "sonner";
import { pageHead } from "@/lib/head";
import {
  getPlatformSettingsAdminFn,
  listPlansAdminFn,
  savePlatformSettingsAdminFn,
} from "@/lib/saas.functions";
import { DEFAULT_PLATFORM_SETTINGS } from "@/lib/entitlements";
import type { PlatformSettingsConfig } from "@/lib/saas-types";
import { SaOverviewBanner, SaPageHeader } from "@/components/nexus/super-admin-shell";
import { PlatformMcpPanel } from "@/components/nexus/platform-mcp-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/super-admin/settings")({
  head: pageHead("Platform Settings", "Global Askivo branding defaults, policies, maintenance and announcements."),
  component: PlatformSettingsAdminPage,
});

function PlatformSettingsAdminPage() {
  const qc = useQueryClient();
  const getSettings = useServerFn(getPlatformSettingsAdminFn);
  const saveSettings = useServerFn(savePlatformSettingsAdminFn);
  const listPlans = useServerFn(listPlansAdminFn);

  const q = useQuery({ queryKey: ["sa-settings"], queryFn: () => getSettings() });
  const plansQ = useQuery({ queryKey: ["sa-plans"], queryFn: () => listPlans() });

  const [cfg, setCfg] = useState<PlatformSettingsConfig>(DEFAULT_PLATFORM_SETTINGS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (q.data) setCfg(q.data);
  }, [q.data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSettings({ data: { settings: cfg } });
      toast.success("Platform settings saved.");
      await qc.invalidateQueries({ queryKey: ["sa-settings"] });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      <SaPageHeader
        badge="Global Configuration"
        title="Platform Settings"
        description="Separate workspace creation defaults from enforced global governance, security, and platform maintenance controls."
        actions={
          <Button
            type="submit"
            size="sm"
            disabled={saving}
            className="h-9 rounded-full bg-[#008080] hover:bg-[#006666] text-white text-xs px-5"
          >
            <Save className="size-3.5 mr-1.5" />
            {saving ? "Saving…" : "Save Platform Settings"}
          </Button>
        }
      />

      <SaOverviewBanner
        icon={Settings}
        title="Askivo Platform Policies"
        subtitle={
          cfg.policies.maintenanceMode
            ? "Maintenance Mode is currently ACTIVE for non-platform users"
            : "All tenant workspaces are operating normally"
        }
        metrics={[
          {
            label: "Self-Serve Signups",
            value: cfg.policies.allowSelfServeWorkspaces ? "Open" : "Super Admin / Invite",
          },
          { label: "Invite Expiry", value: `${cfg.policies.invitationExpiryHours}h` },
          { label: "Support Cap", value: `${cfg.policies.supportAccessMaxMinutes}m` },
          { label: "Retention", value: `${cfg.policies.dataRetentionDays}d` },
        ]}
      />

      <div className="grid grid-cols-1 @2xl:grid-cols-2 gap-5">
        {/* Workspace Provisioning Defaults */}
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#171717]">New Workspace Defaults</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Platform Name</Label>
              <Input
                value={cfg.brandingDefaults.platformName}
                onChange={(e) =>
                  setCfg((p) => ({
                    ...p,
                    brandingDefaults: { ...p.brandingDefaults, platformName: e.target.value },
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Default Plan</Label>
              <Select
                value={cfg.defaults.defaultPlanId}
                onValueChange={(v) =>
                  setCfg((p) => ({ ...p, defaults: { ...p.defaults, defaultPlanId: v } }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(plansQ.data ?? []).map((pl) => (
                    <SelectItem key={pl.id} value={pl.id}>
                      {pl.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Default Trial Days</Label>
              <Input
                type="number"
                min={0}
                value={cfg.defaults.trialDays}
                onChange={(e) =>
                  setCfg((p) => ({
                    ...p,
                    defaults: { ...p.defaults, trialDays: Number(e.target.value) || 0 },
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Default Timezone</Label>
              <Select
                value={cfg.brandingDefaults.defaultTimezone}
                onValueChange={(v) =>
                  setCfg((p) => ({
                    ...p,
                    brandingDefaults: { ...p.brandingDefaults, defaultTimezone: v },
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {cfg.supportedTimezones.map((tz) => (
                    <SelectItem key={tz} value={tz}>
                      {tz}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Default Language</Label>
              <Select
                value={cfg.brandingDefaults.defaultLanguage}
                onValueChange={(v) =>
                  setCfg((p) => ({
                    ...p,
                    brandingDefaults: { ...p.brandingDefaults, defaultLanguage: v },
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {cfg.supportedLanguages.map((lang) => (
                    <SelectItem key={lang} value={lang}>
                      {lang.toUpperCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Accent Color</Label>
              <Input
                value={cfg.brandingDefaults.primaryColor}
                onChange={(e) =>
                  setCfg((p) => ({
                    ...p,
                    brandingDefaults: { ...p.brandingDefaults, primaryColor: e.target.value },
                  }))
                }
              />
            </div>
          </div>
        </div>

        {/* Enforced Governance & Access Policies */}
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#171717]">Enforced Access &amp; Security Policies</h3>
          <div className="space-y-2.5">
            <div className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] px-3 py-2.5 text-xs">
              <span>Allow users to self-create new workspaces</span>
              <Switch
                checked={cfg.policies.allowSelfServeWorkspaces}
                onCheckedChange={(v) =>
                  setCfg((p) => ({
                    ...p,
                    policies: { ...p.policies, allowSelfServeWorkspaces: v },
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] px-3 py-2.5 text-xs">
              <span>Require invitation-only workspace signup</span>
              <Switch
                checked={cfg.policies.requireInviteOnlySignup}
                onCheckedChange={(v) =>
                  setCfg((p) => ({
                    ...p,
                    policies: { ...p.policies, requireInviteOnlySignup: v },
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#EAE4D9] bg-[#FAF8F5] px-3 py-2.5 text-xs">
              <span>Require justification reason for Support Access</span>
              <Switch
                checked={cfg.policies.requireSupportAccessReason}
                onCheckedChange={(v) =>
                  setCfg((p) => ({
                    ...p,
                    policies: { ...p.policies, requireSupportAccessReason: v },
                  }))
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 @sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Invite Expiry (hrs)</Label>
              <Input
                type="number"
                min={1}
                value={cfg.policies.invitationExpiryHours}
                onChange={(e) =>
                  setCfg((p) => ({
                    ...p,
                    policies: { ...p.policies, invitationExpiryHours: Number(e.target.value) || 24 },
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Max Support Mins</Label>
              <Input
                type="number"
                min={10}
                value={cfg.policies.supportAccessMaxMinutes}
                onChange={(e) =>
                  setCfg((p) => ({
                    ...p,
                    policies: { ...p.policies, supportAccessMaxMinutes: Number(e.target.value) || 30 },
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Retention (days)</Label>
              <Input
                type="number"
                min={30}
                value={cfg.policies.dataRetentionDays}
                onChange={(e) =>
                  setCfg((p) => ({
                    ...p,
                    policies: { ...p.policies, dataRetentionDays: Number(e.target.value) || 365 },
                  }))
                }
              />
            </div>
          </div>
        </div>
      </div>

      {/* Maintenance & Announcements */}
      <div className="grid grid-cols-1 @2xl:grid-cols-2 gap-5">
        <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#171717]">Platform Maintenance Mode</h3>
              <p className="text-[11px] text-[#6B7280]">
                Shows a maintenance screen across company workspaces while keeping Super Admin accessible.
              </p>
            </div>
            <Switch
              checked={cfg.policies.maintenanceMode}
              onCheckedChange={(v) =>
                setCfg((p) => ({ ...p, policies: { ...p.policies, maintenanceMode: v } }))
              }
            />
          </div>
          <Textarea
            rows={2}
            value={cfg.policies.maintenanceMessage}
            onChange={(e) =>
              setCfg((p) => ({
                ...p,
                policies: { ...p.policies, maintenanceMessage: e.target.value },
              }))
            }
          />
        </div>

        <div className="rounded-[20px] border border-[#E9E4DC] bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#171717]">Platform-Wide Announcement Banner</h3>
              <p className="text-[11px] text-[#6B7280]">
                Broadcast an announcement to all company workspace headers.
              </p>
            </div>
            <Switch
              checked={cfg.policies.announcementEnabled}
              onCheckedChange={(v) =>
                setCfg((p) => ({
                  ...p,
                  policies: { ...p.policies, announcementEnabled: v },
                }))
              }
            />
          </div>
          <div className="flex gap-2">
            <Input
              value={cfg.policies.announcementText}
              onChange={(e) =>
                setCfg((p) => ({
                  ...p,
                  policies: { ...p.policies, announcementText: e.target.value },
                }))
              }
              placeholder="Notice shown inside company workspaces…"
            />
            <Select
              value={cfg.policies.announcementTone}
              onValueChange={(v) =>
                setCfg((p) => ({
                  ...p,
                  policies: {
                    ...p.policies,
                    announcementTone: v as PlatformSettingsConfig["policies"]["announcementTone"],
                  },
                }))
              }
            >
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="teal">Teal</SelectItem>
                <SelectItem value="info">Neutral</SelectItem>
                <SelectItem value="warning">Warning</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    </form>
    <PlatformMcpPanel />
    </div>
  );
}
