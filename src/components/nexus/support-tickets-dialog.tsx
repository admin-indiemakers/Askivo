import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LifeBuoy, Plus, Send, Building2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createSelfServeWorkspaceFn,
  createSupportTicketFn,
  listMyWorkspaceTicketsFn,
  replySupportTicketFn,
} from "@/lib/saas.functions";
import type { PlatformSupportTicket } from "@/lib/saas-types";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export function CompanySupportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { state } = useStore();
  const wsId = state?.workspaceId || "ws-default";
  const qc = useQueryClient();
  const listTickets = useServerFn(listMyWorkspaceTicketsFn);
  const createTicket = useServerFn(createSupportTicketFn);
  const replyTicket = useServerFn(replySupportTicketFn);

  const [creating, setCreating] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("technical");
  const [priority, setPriority] = useState<PlatformSupportTicket["priority"]>("medium");
  const [description, setDescription] = useState("");
  const [replyText, setReplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const ticketsQuery = useQuery({
    queryKey: ["workspace-support-tickets", wsId],
    queryFn: () => listTickets({ data: { workspaceId: wsId } }),
    enabled: open && Boolean(wsId),
  });

  const tickets = ticketsQuery.data?.tickets ?? [];
  const messages = ticketsQuery.data?.messages ?? [];

  useEffect(() => {
    if (!selectedTicketId && tickets[0]) {
      setSelectedTicketId(tickets[0].id);
    }
  }, [tickets, selectedTicketId]);

  const activeTicket = tickets.find((t) => t.id === selectedTicketId) ?? tickets[0] ?? null;
  const activeMessages = activeTicket
    ? messages.filter((m) => m.ticketId === activeTicket.id)
    : [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    setSubmitting(true);
    try {
      const created = await createTicket({
        data: {
          workspaceId: wsId,
          subject: subject.trim(),
          category,
          priority,
          description: description.trim(),
        },
      });
      toast.success("Support request submitted to Askivo Platform Support.");
      setSubject("");
      setDescription("");
      setCreating(false);
      if (created?.id) setSelectedTicketId(created.id);
      await qc.invalidateQueries({ queryKey: ["workspace-support-tickets", wsId] });
    } catch (err) {
      toast.error((err as Error)?.message || "Could not submit support ticket.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    setSubmitting(true);
    try {
      await replyTicket({
        data: {
          workspaceId: wsId,
          ticketId: activeTicket.id,
          body: replyText.trim(),
          asSuperAdmin: false,
        },
      });
      setReplyText("");
      await qc.invalidateQueries({ queryKey: ["workspace-support-tickets", wsId] });
    } catch (err) {
      toast.error((err as Error)?.message || "Failed to send reply.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl rounded-[24px] border-[#EAE4D9] bg-[#FAF8F5] p-0 overflow-hidden">
        <DialogHeader className="border-b border-[#EAE4D9] bg-white px-6 py-4 flex flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-[#008080]/10 text-[#008080]">
              <LifeBuoy className="size-4.5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-[#171717]">
                Platform Support
              </DialogTitle>
              <DialogDescription className="text-xs text-[#6B7280]">
                Contact Askivo Platform Administrators about billing, limits, AI access, or workspace issues.
              </DialogDescription>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => setCreating((v) => !v)}
            className="rounded-full bg-[#008080] hover:bg-[#006666] text-white text-xs h-8 px-3.5"
          >
            <Plus className="size-3.5 mr-1" />
            {creating ? "Back to Tickets" : "New Ticket"}
          </Button>
        </DialogHeader>

        <div className="p-6 max-h-[70vh] overflow-y-auto">
          {creating ? (
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-4 rounded-2xl border border-[#EAE4D9] bg-white p-5">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Subject</Label>
                <Input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., Request higher member limit or investigate AI quota"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Category</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="technical">Technical Issue</SelectItem>
                      <SelectItem value="billing">Subscription &amp; Billing</SelectItem>
                      <SelectItem value="ai">AI &amp; Quotas</SelectItem>
                      <SelectItem value="security">Security &amp; Access</SelectItem>
                      <SelectItem value="general">General Question</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Priority</Label>
                  <Select
                    value={priority}
                    onValueChange={(v) => setPriority(v as PlatformSupportTicket["priority"])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Details</Label>
                <Textarea
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the request or issue in detail…"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setCreating(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={submitting}
                  className="bg-[#008080] hover:bg-[#006666] text-white"
                >
                  {submitting ? "Submitting…" : "Submit Support Ticket"}
                </Button>
              </div>
            </form>
          ) : ticketsQuery.isLoading ? (
            <p className="text-xs text-[#6B7280] py-8 text-center">Loading support tickets…</p>
          ) : tickets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#DFD8CA] bg-white p-8 text-center space-y-3">
              <LifeBuoy className="mx-auto size-8 text-[#008080]" />
              <p className="text-sm font-semibold text-[#171717]">No support tickets yet</p>
              <p className="text-xs text-[#6B7280] max-w-sm mx-auto">
                Need help with plan upgrades, modules, or workspace configuration? Open a request directly with Askivo Platform Support.
              </p>
              <Button
                size="sm"
                onClick={() => setCreating(true)}
                className="rounded-full bg-[#008080] hover:bg-[#006666] text-white"
              >
                Create Support Ticket
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              <div className="md:col-span-2 space-y-2">
                {tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTicketId(t.id)}
                    className={cn(
                      "w-full text-left rounded-xl border p-3 transition-colors",
                      activeTicket?.id === t.id
                        ? "border-[#008080] bg-white shadow-2xs"
                        : "border-[#EAE4D9] bg-white/70 hover:bg-white",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#171717] truncate">
                        {t.subject}
                      </span>
                      <span className="rounded-full bg-[#FAF6EE] px-2 py-0.5 text-[10px] font-medium capitalize text-[#008080] shrink-0">
                        {t.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#6B7280] capitalize">
                      {t.category} · {t.priority} priority
                    </p>
                  </button>
                ))}
              </div>

              <div className="md:col-span-3 rounded-2xl border border-[#EAE4D9] bg-white p-4 flex flex-col justify-between min-h-[280px]">
                {activeTicket && (
                  <>
                    <div className="space-y-3">
                      <div className="border-b border-[#F2EFE9] pb-2.5">
                        <h3 className="text-sm font-bold text-[#171717]">{activeTicket.subject}</h3>
                        <p className="text-[11px] text-[#6B7280]">
                          Opened {new Date(activeTicket.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                        {activeMessages.map((m) => (
                          <div
                            key={m.id}
                            className={cn(
                              "rounded-xl p-2.5 text-xs",
                              m.senderRole === "super_admin"
                                ? "bg-[#008080]/10 border border-[#008080]/20 text-[#111111]"
                                : "bg-[#FAF8F5] border border-[#EAE4D9] text-[#171717]",
                            )}
                          >
                            <div className="flex items-center justify-between text-[10px] text-[#6B7280] mb-1">
                              <span className="font-semibold text-[#171717]">
                                {m.senderName}{" "}
                                {m.senderRole === "super_admin" ? "(Platform Support)" : ""}
                              </span>
                              <span>{new Date(m.createdAt).toLocaleString()}</span>
                            </div>
                            <p className="whitespace-pre-wrap">{m.body}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <form onSubmit={(e) => void handleReply(e)} className="mt-3 pt-2.5 border-t border-[#F2EFE9] flex gap-2">
                      <Input
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write a reply…"
                        className="h-9 text-xs"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        disabled={submitting || !replyText.trim()}
                        className="h-9 rounded-lg bg-[#008080] hover:bg-[#006666] text-white px-3"
                      >
                        <Send className="size-3.5" />
                      </Button>
                    </form>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CreateSelfServeWorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { ui } = useStore();
  const createWs = useServerFn(createSelfServeWorkspaceFn);
  const [companyName, setCompanyName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);

  const autoSlug = (val: string) =>
    val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) return;
    const cleanSlug = autoSlug(slug || workspaceName || companyName);
    if (!cleanSlug) {
      toast.error("Please provide a valid workspace slug.");
      return;
    }
    setBusy(true);
    try {
      const res = await createWs({
        data: {
          companyName: companyName.trim(),
          workspaceName: workspaceName.trim() || companyName.trim(),
          slug: cleanSlug,
        },
      });
      toast.success(`Workspace "${companyName.trim()}" created!`);
      onOpenChange(false);
      if (res?.workspaceId) {
        await ui?.switchWorkspace?.(res.workspaceId);
      }
    } catch (err) {
      toast.error((err as Error)?.message || "Could not create workspace.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-[24px] border-[#EAE4D9] bg-[#FAF8F5]">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-[#008080]/10 text-[#008080]">
              <Building2 className="size-4.5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-[#171717]">
                Create New Workspace
              </DialogTitle>
              <DialogDescription className="text-xs text-[#6B7280]">
                Launch a dedicated company workspace under your account.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 pt-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Company Name</Label>
            <Input
              required
              value={companyName}
              onChange={(e) => {
                setCompanyName(e.target.value);
                if (!workspaceName) setSlug(autoSlug(e.target.value));
              }}
              placeholder="e.g., Asimovs Robotics"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Workspace Display Name</Label>
            <Input
              value={workspaceName}
              onChange={(e) => {
                setWorkspaceName(e.target.value);
                if (!slug) setSlug(autoSlug(e.target.value));
              }}
              placeholder="e.g., Asimovs Product & Engineering"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Workspace URL Slug</Label>
            <Input
              required
              value={slug}
              onChange={(e) => setSlug(autoSlug(e.target.value))}
              placeholder="asimovs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={busy}
              className="rounded-full bg-[#008080] hover:bg-[#006666] text-white px-4"
            >
              <CheckCircle2 className="size-3.5 mr-1.5" />
              {busy ? "Creating…" : "Create Workspace"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
