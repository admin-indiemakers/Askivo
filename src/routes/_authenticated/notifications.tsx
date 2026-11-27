import { createFileRoute } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { AtSign, Bell, Clock, FolderKanban, MessageSquare, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActions, useStore } from "@/lib/store";
import { pageHead } from "@/lib/head";
import { Empty, PageHeader, Panel } from "@/components/nexus/bits";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/notifications")({
  head: pageHead("Notifications", "Assignments, mentions, comments and deadline reminders."),
  component: NotificationsPage,
});

const icons = {
  assignment: UserCheck,
  mention: AtSign,
  comment: MessageSquare,
  deadline: Clock,
  project: FolderKanban,
};

function NotificationsPage() {
  const { state } = useStore();
  const { readNotification, readAll } = useActions();
  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle={`${state.notifications.filter((n) => !n.read).length} unread`}
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={readAll}
            className="h-9 rounded-full border-[#E9E4DC] bg-[#FFFFFF] hover:bg-[#FAF6EE] text-xs font-semibold text-[#171717] px-4 shadow-2xs cursor-pointer"
          >
            Mark all as read
          </Button>
        }
      />
      <Panel>
        {state.notifications.length === 0 && <Empty title="You’re all caught up" />}
        {state.notifications.map((n) => {
          const I = icons[n.kind] ?? Bell;
          return (
            <button
              key={n.id}
              onClick={() => readNotification(n.id)}
              className={cn(
                "flex w-full items-center gap-3.5 border-b border-[#E9E4DC]/60 px-5 py-3.5 text-left last:border-0 hover:bg-[#FFFFFF]/70 transition-colors cursor-pointer",
                !n.read && "bg-[#FAF6EE]/80",
              )}
            >
              <span className="flex size-9 items-center justify-center rounded-xl bg-[#FFFFFF] border border-[#E9E4DC] shadow-2xs text-[#6B7280]">
                <I className="size-4 text-[#57534E]" />
              </span>
              <span className="flex-1">
                <span className={cn("block text-xs sm:text-sm text-[#171717]", !n.read ? "font-bold" : "font-medium")}>
                  {n.text}
                </span>
                <span className="text-[11px] text-[#6B7280]">
                  {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
                </span>
              </span>
              {!n.read && <span className="size-2 rounded-full bg-[#008080]" aria-label="Unread" />}
            </button>
          );
        })}
      </Panel>
    </div>
  );
}
