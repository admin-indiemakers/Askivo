import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, LifeBuoy, Search, Send } from "lucide-react";
import { toast } from "sonner";
import { pageHead } from "@/lib/head";
import {
  listPlatformSupportAdminFn,
  replySupportTicketFn,
  updatePlatformSupportAdminFn,
} from "@/lib/saas.functions";
import type { PlatformSupportTicket } from "@/lib/saas-types";
import {
  SaOverviewBanner,
  SaPageHeader,
  SaStatusPill,
} from "@/components/nexus/super-admin-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/super-admin/support")({
  head: pageHead("Platform Support", "Respond to company workspace tickets and resolve escalations."),
  component: PlatformSupportAdminPage,
});

function PlatformSupportAdminPage() {
  const qc = useQueryClient();
  const listSupport = useServerFn(listPlatformSupportAdminFn);
  const updateTicket = useServerFn(updatePlatformSupportAdminFn);
  const replyTicket = useServerFn(replySupportTicketFn);

  const q = useQuery({ queryKey: ["sa-support"], queryFn: () => listSupport() });

  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyTicketId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      toast.success("Ticket ID copied");
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      toast.error("Could not copy Ticket ID");
    }
  };

  const tickets = (q.data?.tickets ?? []) as PlatformSupportTicket[];
  const messages = q.data?.messages ?? [];

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (!query) return true;
      return (
        t.id.toLowerCase().includes(query) ||
        t.subject.toLowerCase().includes(query) ||
        (t.companyName || "").toLowerCase().includes(query) ||
        t.createdByEmail.toLowerCase().includes(query)
      );
    });
  }, [tickets, statusFilter, search]);

  useEffect(() => {
    if (!selectedId && filtered[0]) setSelectedId(filtered[0].id);
  }, [filtered, selectedId]);

  const active = filtered.find((t) => t.id === selectedId) ?? filtered[0] ?? null;
  const thread = active ? messages.filter((m) => m.ticketId === active.id) : [];

  useEffect(() => {
    setResolutionNotes(active?.resolutionNotes || "");
  }, [active?.id, active?.resolutionNotes]);

  const invalidate = async () => {
    await qc.invalidateQueries({ queryKey: ["sa-support"] });
    await qc.invalidateQueries({ queryKey: ["sa-overview"] });
  };

  return (
    <div className="space-y-6">
      <SaPageHeader
        badge="Customer Escalations"
        title="Platform Support Inbox"
        description="Triage requests across all tenant organizations, reply directly, and record audited resolutions."
      />

      <SaOverviewBanner
        icon={LifeBuoy}
        title="Support Operations"
        subtitle="Workspace administrators can file tickets from their Workspace Support menu"
        metrics={[
          { label: "Total Tickets", value: tickets.length },
          {
            label: "Open / In Progress",
            value: tickets.filter((t) => t.status === "open" || t.status === "in_progress").length,
          },
          {
            label: "Resolved",
            value: tickets.filter((t) => t.status === "resolved" || t.status === "closed").length,
          },
        ]}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="size-3.5 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search subject, company, email…"
            className="pl-8 h-9 rounded-full bg-white border-[#E9E4DC] text-xs"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[150px] h-9 rounded-full bg-white border-[#E9E4DC] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="in_progress">In Progress</SelectItem>
            <SelectItem value="waiting_on_customer">Waiting on Customer</SelectItem>
            <SelectItem value="resolved">Resolved</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-[#DFD8CA] bg-[#FAF8F5] p-10 text-center text-xs text-[#6B7280]">
          No support tickets match the active filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 @3xl:grid-cols-12 gap-5">
          {/* Ticket List */}
          <div className="@3xl:col-span-4 space-y-2">
            {filtered.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={cn(
                  "w-full text-left rounded-[16px] border p-3.5 transition-colors cursor-pointer",
                  active?.id === t.id
                    ? "border-[#008080] bg-[#FAF6EE]"
                    : "border-[#E9E4DC] bg-white hover:bg-[#FAF8F5]",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#171717] truncate">{t.subject}</span>
                  <SaStatusPill status={t.status} />
                </div>
                <p className="mt-1 text-[11px] font-medium text-[#008080] truncate">
                  {t.companyName || t.workspaceId}
                </p>
                <p className="text-[11px] text-[#6B7280] truncate">
                  {t.createdByName} · {t.priority} · {new Date(t.updatedAt).toLocaleDateString()}
                </p>
                <p className="mt-1 font-mono text-[10px] text-[#6B7280] truncate">
                  ID: {t.id}
                </p>
              </button>
            ))}
          </div>

          {/* Ticket Detail & Thread */}
          <div className="@3xl:col-span-8 rounded-[20px] border border-[#E9E4DC] bg-white p-5 flex flex-col justify-between gap-4">
            {active && (
              <>
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F2EFE9] pb-3">
                    <div>
                      <h3 className="text-base font-bold text-[#171717]">{active.subject}</h3>
                      <p className="text-xs text-[#6B7280]">
                        {active.companyName} · From {active.createdByName} ({active.createdByEmail})
                      </p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E9E4DC] bg-[#FAF8F5] px-2.5 py-0.5 font-mono text-[11px] text-[#171717]">
                          Ticket ID: {active.id}
                          <button
                            type="button"
                            onClick={() => void copyTicketId(active.id)}
                            className="inline-flex items-center text-[#008080] hover:text-[#006666] cursor-pointer"
                            title="Copy Ticket ID"
                          >
                            {copiedId === active.id ? (
                              <Check className="size-3" />
                            ) : (
                              <Copy className="size-3" />
                            )}
                          </button>
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        value={active.status}
                        onValueChange={async (status) => {
                          await updateTicket({
                            data: {
                              ticketId: active.id,
                              status: status as PlatformSupportTicket["status"],
                            },
                          });
                          toast.success(`Status updated to ${status}`);
                          await invalidate();
                        }}
                      >
                        <SelectTrigger className="h-8 w-40 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="open">Open</SelectItem>
                          <SelectItem value="in_progress">In Progress</SelectItem>
                          <SelectItem value="waiting_on_customer">Waiting on Customer</SelectItem>
                          <SelectItem value="resolved">Resolved</SelectItem>
                          <SelectItem value="closed">Closed</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button asChild size="sm" variant="outline" className="h-8 rounded-full text-xs">
                        <Link
                          to="/super-admin/workspaces/$workspaceId"
                          params={{ workspaceId: active.workspaceId }}
                        >
                          <ExternalLink className="size-3.5 mr-1" />
                          Inspect Workspace
                        </Link>
                      </Button>
                    </div>
                  </div>

                  {/* Conversation */}
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {thread.map((m) => (
                      <div
                        key={m.id}
                        className={cn(
                          "rounded-xl p-3 text-xs",
                          m.senderRole === "super_admin"
                            ? "bg-[#008080]/10 border border-[#008080]/20"
                            : "bg-[#FAF8F5] border border-[#EAE4D9]",
                        )}
                      >
                        <div className="flex items-center justify-between text-[10px] text-[#6B7280] mb-1">
                          <span className="font-bold text-[#171717]">
                            {m.senderName}{" "}
                            {m.senderRole === "super_admin" ? "(Super Admin)" : "(Customer)"}
                          </span>
                          <span>{new Date(m.createdAt).toLocaleString()}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-[#171717]">{m.body}</p>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1.5 border-t border-[#F2EFE9] pt-3">
                    <label className="text-[11px] font-semibold text-[#6B7280]">
                      Internal / Resolution Notes
                    </label>
                    <div className="flex gap-2">
                      <Input
                        value={resolutionNotes}
                        onChange={(e) => setResolutionNotes(e.target.value)}
                        placeholder="Summary of root cause / fix…"
                        className="h-8 text-xs"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        onClick={async () => {
                          await updateTicket({
                            data: { ticketId: active.id, resolutionNotes },
                          });
                          toast.success("Resolution notes saved.");
                          await invalidate();
                        }}
                      >
                        Save Notes
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Reply Form */}
                <form
                  className="flex gap-2 pt-2 border-t border-[#F2EFE9]"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!replyBody.trim()) return;
                    setSending(true);
                    try {
                      await replyTicket({
                        data: {
                          workspaceId: active.workspaceId,
                          ticketId: active.id,
                          body: replyBody.trim(),
                          asSuperAdmin: true,
                        },
                      });
                      setReplyBody("");
                      toast.success("Reply sent.");
                      await invalidate();
                    } catch (err) {
                      toast.error((err as Error).message);
                    } finally {
                      setSending(false);
                    }
                  }}
                >
                  <Textarea
                    rows={2}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Reply as Askivo Platform Support…"
                    className="text-xs resize-none"
                  />
                  <Button
                    type="submit"
                    disabled={sending || !replyBody.trim()}
                    className="bg-[#008080] hover:bg-[#006666] text-white self-end"
                  >
                    <Send className="size-4" />
                  </Button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
