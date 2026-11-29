import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  formatISO,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Flag,
  Plus,
  Trash2,
  User,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MemberAvatar, PriorityPill, StatusPill, colorClass } from "@/components/nexus/bits";
import { pageHead } from "@/lib/head";
import { memberById, projectById } from "@/lib/selectors";
import { useActions, useStore } from "@/lib/store";
import type { CalendarEvent } from "@/lib/types";
import { useServerFn } from "@tanstack/react-start";
import { sendCalendarEventEmail } from "@/lib/ai.functions";
import {
  downloadIcsFile,
  generateGoogleCalendarUrl,
  generateInstantMeetingUrl,
  generateOutlookCalendarUrl,
} from "@/lib/calendar-links";
import { cn } from "@/lib/utils";
import { useWorkspaceSettings } from "@/lib/workspace-settings-hook";

export const Route = createFileRoute("/_authenticated/calendar")({
  head: pageHead(
    "Calendar",
    "Team meetings, task deadlines, and project milestones by month, week, or day.",
  ),
  component: CalendarPage,
});

function formatEventTime(startIso: string, endIso?: string) {
  try {
    const s = new Date(startIso);
    const startStr = s.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (!endIso) return startStr;
    const e = new Date(endIso);
    const endStr = e.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return `${startStr} – ${endStr}`;
  } catch {
    return "";
  }
}

function CalendarPage() {
  const { state, ui } = useStore();
  const { createCalendarEvent, deleteCalendarEvent } = useActions();
  const { settings } = useWorkspaceSettings();
  const bannerBg = settings.branding.bannerBackgroundColor || "";
  const dispatchEmail = useServerFn(sendCalendarEventEmail);

  const selectableMembers = useMemo(() => {
    const seen = new Set<string>();
    return state.members.filter((m) => {
      const k = m.name.trim().toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [state.members]);

  const [cursor, setCursor] = useState(new Date());
  const [mode, setMode] = useState<"month" | "week" | "day">("month");
  const [proj, setProj] = useState("all");
  const [who, setWho] = useState("all");
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [mobileActiveDate, setMobileActiveDate] = useState<Date>(() => new Date());

  // Selected meeting view / details modal
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);

  // New Meeting modal state
  const [newMeetingOpen, setNewMeetingOpen] = useState(false);
  const [meetingTitle, setMeetingTitle] = useState("");
  const [meetingDate, setMeetingDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [meetingStartTime, setMeetingStartTime] = useState("16:00");
  const [meetingEndTime, setMeetingEndTime] = useState("16:30");
  const [meetingProjectId, setMeetingProjectId] = useState("none");
  const [meetingAttendeeIds, setMeetingAttendeeIds] = useState<string[]>([]);
  const [meetingLocation, setMeetingLocation] = useState("Virtual");
  const [meetingUrl, setMeetingUrl] = useState(() => generateInstantMeetingUrl("team-sync"));
  const [meetingDescription, setMeetingDescription] = useState("");
  const [savingMeeting, setSavingMeeting] = useState(false);

  const range =
    mode === "month"
      ? {
          start: startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }),
          end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }),
        }
      : mode === "week"
        ? {
            start: startOfWeek(cursor, { weekStartsOn: 1 }),
            end: endOfWeek(cursor, { weekStartsOn: 1 }),
          }
        : { start: cursor, end: cursor };
  const days = eachDayOfInterval(range);

  const tasks = state.tasks.filter(
    (t) => (proj === "all" || t.projectId === proj) && (who === "all" || t.assigneeId === who),
  );

  const milestones = state.projects
    .filter((p) => proj === "all" || p.id === proj)
    .flatMap((p) => p.milestones.map((m) => ({ ...m, p })));

  const events = (state.events ?? []).filter(
    (e) =>
      (proj === "all" || e.projectId === proj) &&
      (who === "all" || e.attendeeIds.includes(who) || e.createdBy === who),
  );

  const step = (n: number) =>
    setCursor((c) =>
      mode === "month" ? addMonths(c, n) : addDays(c, n * (mode === "week" ? 7 : 1)),
    );

  const selectedIso = selectedDate ? formatISO(selectedDate, { representation: "date" }) : null;
  const selectedDayTasks = selectedIso ? tasks.filter((t) => t.dueDate === selectedIso) : [];
  const selectedDayMilestones = selectedIso ? milestones.filter((m) => m.date === selectedIso) : [];

  const activeIso = formatISO(mobileActiveDate, { representation: "date" });
  const activeDayTasks = tasks.filter((t) => t.dueDate === activeIso);
  const activeDayMilestones = milestones.filter((m) => m.date === activeIso);
  const activeDayEvents = events.filter((e) => e.date === activeIso);

  const handleOpenCreateMeeting = (defaultDate?: string) => {
    const todayStr = format(new Date(), "yyyy-MM-dd");
    const rawTarget = defaultDate || format(cursor, "yyyy-MM-dd");
    const targetDate = rawTarget < todayStr ? todayStr : rawTarget;
    setMeetingDate(targetDate);
    setMeetingTitle("Team Sync");

    const now = new Date();
    const start = new Date(now.getTime() + 15 * 60 * 1000);
    start.setMinutes(start.getMinutes() >= 30 ? 60 : 30, 0, 0);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    const formatTime = (d: Date) =>
      `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    setMeetingStartTime(formatTime(start));
    setMeetingEndTime(formatTime(end));

    setMeetingProjectId(proj !== "all" ? proj : "none");
    setMeetingAttendeeIds(selectableMembers.map((m) => m.id));
    setMeetingLocation("Virtual");
    setMeetingUrl(generateInstantMeetingUrl("team-sync"));
    setMeetingDescription("");
    setNewMeetingOpen(true);
  };

  const handleSaveMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingTitle.trim()) {
      toast.error("Please enter a meeting title.");
      return;
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    if (meetingDate < todayIso) {
      toast.error(`Cannot schedule a meeting on a past date. Today is ${todayIso}.`);
      return;
    }
    const startMs = new Date(`${meetingDate}T${meetingStartTime}:00`).getTime();
    if (startMs < Date.now() - 2 * 60 * 1000) {
      toast.error("Cannot schedule a meeting in the past. Please select a future time.");
      return;
    }
    if (meetingEndTime <= meetingStartTime) {
      toast.error("Meeting end time must be after start time.");
      return;
    }
    setSavingMeeting(true);
    try {
      const startIso = new Date(`${meetingDate}T${meetingStartTime}:00`).toISOString();
      const endIso = new Date(`${meetingDate}T${meetingEndTime}:00`).toISOString();

      const created = await createCalendarEvent({
        title: meetingTitle.trim(),
        description: meetingDescription.trim(),
        date: meetingDate,
        startTime: startIso,
        endTime: endIso,
        projectId: meetingProjectId === "none" ? null : meetingProjectId,
        createdBy: state.meId || null,
        attendeeIds: meetingAttendeeIds,
        location: meetingLocation.trim() || "Virtual",
        meetingUrl: meetingUrl.trim(),
      });

      if (created) {
        toast.success(`Scheduled meeting “${created.title}”.`);
        setNewMeetingOpen(false);
        void dispatchEmail({ data: { eventId: created.id } }).catch(() => {});
      }
    } finally {
      setSavingMeeting(false);
    }
  };

  const handleDeleteMeeting = async (id: string) => {
    const ok = await deleteCalendarEvent(id);
    if (ok) {
      toast.success("Meeting cancelled.");
      setSelectedEvent(null);
    }
  };

  const linkInput = useMemo(() => {
    if (!selectedEvent) return null;
    return {
      title: selectedEvent.title,
      description: selectedEvent.description,
      startTime: selectedEvent.startTime,
      endTime: selectedEvent.endTime,
      location: selectedEvent.location,
      meetingUrl: selectedEvent.meetingUrl,
    };
  }, [selectedEvent]);

  return (
    <div className="calendar-root space-y-3 sm:space-y-4 pb-24 sm:pb-16">
      {/* 1. Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-0.5">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E9E4DC] bg-[#FFFFFF] px-3 py-1 text-xs font-medium text-[#6B7280] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <span className="size-2 rounded-full bg-[#008080]" />
            Calendar Workspace
          </div>
          <h1 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
            Calendar
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[#6B7280]">
            Team meetings, task deadlines, and project milestones across your workspace.
          </p>
        </div>

        {/* Action Controls */}
        <div
          className={cn(
            "flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto",
            ui.aiOpen && "sm:flex-wrap",
          )}
        >
          <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
            <Select value={proj} onValueChange={setProj}>
              <SelectTrigger
                className="h-9 w-full sm:w-36 md:w-40 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE] cursor-pointer"
                aria-label="Project filter"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All projects</SelectItem>
                {state.projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={who} onValueChange={setWho}>
              <SelectTrigger
                className="h-9 w-full sm:w-36 md:w-40 rounded-full border-[#E9E4DC] bg-[#FFFFFF] text-xs font-medium text-[#171717] shadow-2xs hover:bg-[#FAF6EE] cursor-pointer"
                aria-label="Assignee filter"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Everyone</SelectItem>
                {state.members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleOpenCreateMeeting()}
              className="h-9 rounded-full border-[#E9E4DC] bg-[#FFFFFF] hover:bg-[#FAF6EE] text-xs font-semibold text-[#171717] shadow-2xs gap-1.5 px-3.5 cursor-pointer justify-center"
            >
              <Video className="size-3.5 text-purple-600" />
              Meeting
            </Button>

            <Button
              size="sm"
              onClick={() => ui.setCreateTaskOpen({})}
              className="h-9 rounded-full bg-[#008080] hover:bg-[#007070] text-white shadow-xs text-xs font-semibold gap-1.5 px-4 cursor-pointer justify-center"
            >
              <Plus className="size-3.5 stroke-[2.5]" />
              Task
            </Button>
          </div>
        </div>
      </div>

      {/* 2. Calendar Overview Card */}
      <div
        className={cn(
          "calendar-overview-card relative overflow-hidden rounded-[20px] border border-[#E9E4DC] p-3.5 sm:p-4 shadow-[0_3px_12px_rgba(0,0,0,0.04)] justify-between gap-3",
          !bannerBg && "bg-gradient-to-r from-[#FAF6EE] via-[#FDFBF7] to-[#F7F2E7]",
          ui.aiOpen
            ? "flex flex-col 2xl:flex-row 2xl:items-center"
            : "flex flex-col lg:flex-row lg:items-center",
        )}
        style={bannerBg ? { background: bannerBg } : undefined}
      >
        <svg
          className="pointer-events-none absolute right-0 top-0 h-full w-2/3 opacity-30 select-none"
          viewBox="0 0 600 130"
          fill="none"
          preserveAspectRatio="none"
        >
          <path
            d="M120,0 C220,110 340,25 460,80 C520,110 570,60 600,50 L600,0 Z"
            fill="url(#cal-wave-1)"
          />
          <path
            d="M0,130 C140,75 280,140 420,95 C500,65 560,105 600,115 L600,130 Z"
            fill="url(#cal-wave-2)"
          />
          <defs>
            <linearGradient id="cal-wave-1" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#EADECB" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#DFD2BC" stopOpacity="0.7" />
            </linearGradient>
            <linearGradient id="cal-wave-2" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F5ECE0" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#EADECB" stopOpacity="0.5" />
            </linearGradient>
          </defs>
        </svg>

        {/* Left: Heading, Icon, Description */}
        <div className="relative z-10 flex items-center gap-3 min-w-0">
          <div className="flex size-9 sm:size-10 shrink-0 items-center justify-center rounded-xl bg-[#F7EFE2] text-[#8C6D3F] shadow-2xs">
            <CalendarIcon className="size-4.5 sm:size-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[#171717] tracking-tight">
              Calendar Overview
            </h2>
            <p className="text-xs text-[#6B7280]">
              Track upcoming meetings, milestones, and task due dates.
            </p>
          </div>
        </div>

        {/* Right: 4 Metrics */}
        <div
          className={cn(
            "relative z-10 items-center flex-1",
            ui.aiOpen
              ? "grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 w-full 2xl:max-w-2xl"
              : "grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 md:gap-5 max-w-2xl",
          )}
        >
          {/* 1. Scheduled Meetings */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#F5EEFB] text-[#7E22CE]">
              <Video className="size-3.5" />
            </div>
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {events.length}
              </p>
              <p className="text-[11px] text-[#6B7280] font-medium mt-0.5 truncate">
                Meetings
              </p>
            </div>
          </div>

          {/* 2. Tasks Due */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#F3EFEA] text-[#57534E]">
              <Clock className="size-3.5" />
            </div>
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {tasks.filter((t) => t.dueDate && t.status !== "done").length}
              </p>
              <p className="text-[11px] text-[#6B7280] font-medium mt-0.5 truncate">
                Tasks Due
              </p>
            </div>
          </div>

          {/* 3. Milestones */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#B45309]">
              <Flag className="size-3.5" />
            </div>
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {milestones.length}
              </p>
              <p className="text-[11px] text-[#6B7280] font-medium mt-0.5 truncate">
                Milestones
              </p>
            </div>
          </div>

          {/* 4. Completed Tasks */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 rounded-xl bg-white/60 sm:bg-transparent border border-[#E9E4DC]/60 sm:border-none sm:border-l sm:border-[#E9E4DC]/80 p-2 sm:p-0 sm:pl-3">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#EAF5EE] text-[#1E7E4E]">
              <CheckCircle2 className="size-3.5" />
            </div>
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-bold text-[#171717] leading-none tracking-tight tabular-nums">
                {tasks.filter((t) => t.status === "done").length}
              </p>
              <p className="text-[11px] text-[#6B7280] font-medium mt-0.5 truncate">
                Completed
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Calendar Navigation Toolbar */}
      <div className="flex flex-col xs:flex-row items-stretch xs:items-center justify-between gap-2.5 pt-0.5">
        <div className="flex items-center justify-between xs:justify-start gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="size-7 sm:size-8 rounded-full border-[#E9E4DC] bg-[#FFFFFF] hover:bg-[#FAF6EE] text-[#171717] shadow-2xs cursor-pointer shrink-0"
              aria-label="Previous"
              onClick={() => step(-1)}
            >
              <ChevronLeft className="size-3.5 sm:size-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 sm:h-8 rounded-full border-[#E9E4DC] bg-[#FFFFFF] hover:bg-[#FAF6EE] text-xs font-semibold text-[#171717] px-2.5 sm:px-3 shadow-2xs cursor-pointer shrink-0"
              onClick={() => {
                const now = new Date();
                setCursor(now);
                setMobileActiveDate(now);
              }}
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="size-7 sm:size-8 rounded-full border-[#E9E4DC] bg-[#FFFFFF] hover:bg-[#FAF6EE] text-[#171717] shadow-2xs cursor-pointer shrink-0"
              aria-label="Next"
              onClick={() => step(1)}
            >
              <ChevronRight className="size-3.5 sm:size-4" />
            </Button>
          </div>
          <h2 className="text-sm sm:text-base font-bold text-[#171717] tracking-tight whitespace-nowrap pl-1">
            {format(cursor, mode === "day" ? "EEEE, MMMM d, yyyy" : "MMMM yyyy")}
          </h2>
        </div>

        <div className="flex items-center justify-center gap-0.5 rounded-full bg-[#FFFFFF] p-1 border border-[#E9E4DC] shadow-2xs shrink-0 self-center xs:self-auto">
          {(["month", "week", "day"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium capitalize transition-all cursor-pointer",
                mode === m
                  ? "bg-[#FAF6EE] text-[#171717] font-semibold shadow-2xs border border-[#E9E4DC]/60"
                  : "text-[#6B7280] hover:text-[#171717]",
              )}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* 4. Compact Calendar Grid */}
      <div className="overflow-hidden rounded-[20px] border border-[#E9E4DC] bg-[#FFFFFF] shadow-[0_3px_12px_rgba(0,0,0,0.04)]">
        {mode !== "day" && (
          <div className="grid grid-cols-7 border-b border-[#E9E4DC] bg-[#FAF6EE]">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="px-1 sm:px-2 py-1.5 text-center text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                {d}
              </div>
            ))}
          </div>
        )}

        {/* Month & Day Grid (and Desktop Week Grid) */}
        <div
          className={cn(
            "grid",
            mode === "day" ? "grid-cols-1" : "grid-cols-7",
            mode === "week" && "hidden sm:grid",
          )}
        >
          {days.map((day) => {
            const iso = formatISO(day, { representation: "date" });
            const dt = tasks.filter((t) => t.dueDate === iso);
            const dm = milestones.filter((m) => m.date === iso);
            const de = events.filter((e) => e.date === iso);
            const isSelected = selectedDate ? isSameDay(day, selectedDate) : false;
            const isActive = isSameDay(day, mobileActiveDate);
            const totalItems = de.length + dm.length + dt.length;

            return (
              <div
                key={iso}
                onClick={() => {
                  setMobileActiveDate(day);
                  if (typeof window !== "undefined" && window.innerWidth >= 768) {
                    setSelectedDate(day);
                  }
                }}
                className={cn(
                  "group relative border-b border-r border-[#E9E4DC]/70 p-1 sm:p-1.5 cursor-pointer transition-colors hover:bg-[#FAF6EE]/50",
                  mode === "month" ? "min-h-[50px] sm:h-16 lg:h-[70px] overflow-hidden" : "min-h-48",
                  mode === "month" && !isSameMonth(day, cursor) && "bg-[#FAF8F5]/60 text-[#A8A29E]",
                  isActive && "bg-teal-50/50 sm:bg-transparent ring-1 ring-inset ring-[#008080]/30 sm:ring-0",
                  isSelected && "ring-2 ring-[#008080] ring-inset bg-[#FAF6EE]/70",
                )}
              >
                <div className="mb-0.5 flex items-center justify-between">
                  <span
                    className={cn(
                      "flex size-5 sm:size-5.5 items-center justify-center rounded-full text-[10.5px] font-medium transition-colors",
                      isToday(day)
                        ? "bg-[#008080] font-bold text-white shadow-2xs"
                        : isActive
                          ? "bg-teal-100 text-[#008080] font-bold sm:bg-transparent sm:text-[#171717]"
                          : "text-[#171717] group-hover:font-semibold",
                    )}
                  >
                    {format(day, "d")}
                  </span>
                  <div className="hidden sm:flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      aria-label={`Schedule meeting on ${iso}`}
                      title="Schedule meeting"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenCreateMeeting(iso);
                      }}
                      className="rounded p-0.5 text-[#6B7280] hover:text-[#171717] hover:bg-[#FAF6EE]"
                    >
                      <Video className="size-2.5 text-purple-600" />
                    </button>
                    <button
                      aria-label={`Add task on ${iso}`}
                      title="Add task"
                      onClick={(e) => {
                        e.stopPropagation();
                        ui.setCreateTaskOpen({ dueDate: iso });
                      }}
                      className="rounded p-0.5 text-[#6B7280] hover:text-[#171717] hover:bg-[#FAF6EE]"
                    >
                      <Plus className="size-2.5" />
                    </button>
                  </div>
                </div>

                {/* Mobile View: Event Indicator Badges / Dots */}
                <div className="sm:hidden flex flex-wrap items-center justify-center gap-1 pt-0.5">
                  {de.length > 0 && (
                    <span className="size-1.5 rounded-full bg-purple-600 ring-1 ring-purple-300" title={`${de.length} meeting(s)`} />
                  )}
                  {dm.length > 0 && (
                    <span className="size-1.5 rounded-full bg-amber-500 ring-1 ring-amber-300" title={`${dm.length} milestone(s)`} />
                  )}
                  {dt.length > 0 && (
                    <span className="size-1.5 rounded-full bg-[#008080] ring-1 ring-teal-300" title={`${dt.length} task(s)`} />
                  )}
                  {totalItems > 3 && (
                    <span className="text-[8px] font-bold text-[#8C6D3F] leading-none">
                      +{totalItems - 3}
                    </span>
                  )}
                </div>

                {/* Desktop View: Full Text Pills */}
                <div className="hidden sm:block space-y-0.5">
                  {/* Meetings */}
                  {de.slice(0, mode === "month" ? 1 : 10).map((e) => (
                    <button
                      key={e.id}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setSelectedEvent(e);
                      }}
                      className="flex w-full items-center gap-1 truncate rounded border border-purple-200/80 bg-purple-50/90 text-purple-950 hover:bg-purple-100 px-1 py-0.2 text-left text-[9.5px] font-medium transition-colors"
                    >
                      <Video className="size-2 shrink-0 text-purple-600" />
                      <span className="shrink-0 font-mono text-[8.5px] text-purple-700">
                        {formatEventTime(e.startTime)}
                      </span>
                      <span className="truncate">{e.title}</span>
                    </button>
                  ))}

                  {/* Milestones */}
                  {dm.slice(0, mode === "month" ? 1 : 10).map((m) => (
                    <div
                      key={m.id}
                      className="truncate rounded border border-amber-200 bg-amber-50 px-1 py-0.2 text-[9.5px] font-medium text-amber-900"
                    >
                      ◆ {m.title}
                    </div>
                  ))}

                  {/* Tasks */}
                  {dt
                    .slice(0, mode === "month" ? (de.length > 0 || dm.length > 0 ? 1 : 2) : 20)
                    .map((t) => (
                      <button
                        key={t.id}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          ui.setOpenTaskId(t.id);
                        }}
                        className={cn(
                          "flex w-full items-center gap-1 truncate rounded px-1 py-0.2 text-left text-[9.5px] hover:bg-[#FAF6EE] text-[#374151]",
                          t.status === "done" && "text-[#9CA3AF] line-through",
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            colorClass(projectById(state, t.projectId)?.color ?? ""),
                          )}
                        />
                        <span className="truncate">{t.title}</span>
                      </button>
                    ))}

                  {mode === "month" && totalItems > (de.length > 0 || dm.length > 0 ? 2 : 2) && (
                    <p className="px-1 text-[8.5px] font-semibold text-[#8C6D3F]">
                      +{totalItems - (de.length > 0 || dm.length > 0 ? 2 : 2)} more
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Mobile Week View: Stacked 7-Day Agenda List */}
        {mode === "week" && (
          <div className="sm:hidden divide-y divide-[#E9E4DC]/80 bg-white">
            {days.map((day) => {
              const iso = formatISO(day, { representation: "date" });
              const dt = tasks.filter((t) => t.dueDate === iso);
              const dm = milestones.filter((m) => m.date === iso);
              const de = events.filter((e) => e.date === iso);
              const isCurToday = isToday(day);

              return (
                <div
                  key={iso}
                  className={cn(
                    "p-3 space-y-2 transition-colors",
                    isCurToday ? "bg-teal-50/30" : "hover:bg-[#FAF8F5]",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "flex size-6 items-center justify-center rounded-full text-xs font-bold",
                          isCurToday ? "bg-[#008080] text-white" : "bg-[#FAF6EE] text-[#171717] border border-[#E9E4DC]",
                        )}
                      >
                        {format(day, "d")}
                      </span>
                      <span className="text-xs font-bold text-[#171717]">
                        {format(day, "EEEE")}
                      </span>
                      {isCurToday && (
                        <span className="text-[10px] font-semibold text-[#008080] bg-teal-100/70 px-1.5 py-0.2 rounded-full">
                          Today
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenCreateMeeting(iso)}
                        className="p-1 rounded text-purple-700 hover:bg-purple-100/60"
                        title="Schedule meeting"
                        aria-label={`Schedule meeting on ${iso}`}
                      >
                        <Video className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => ui.setCreateTaskOpen({ dueDate: iso })}
                        className="p-1 rounded text-[#008080] hover:bg-teal-100/60"
                        title="Add task"
                        aria-label={`Add task on ${iso}`}
                      >
                        <Plus className="size-3" />
                      </button>
                    </div>
                  </div>

                  {/* Meetings */}
                  {de.map((e) => (
                    <button
                      key={e.id}
                      onClick={() => setSelectedEvent(e)}
                      className="flex w-full items-center justify-between p-2 rounded-xl border border-purple-200/80 bg-purple-50/70 text-left gap-2"
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <Video className="size-3 text-purple-600 shrink-0" />
                        <span className="text-xs font-semibold text-purple-950 truncate">{e.title}</span>
                      </div>
                      <span className="text-[10px] text-purple-700 font-mono shrink-0">
                        {formatEventTime(e.startTime)}
                      </span>
                    </button>
                  ))}

                  {/* Milestones */}
                  {dm.map((m) => (
                    <div key={m.id} className="p-2 rounded-xl border border-amber-200 bg-amber-50/80 text-xs font-medium text-amber-900 flex items-center justify-between">
                      <span>◆ {m.title}</span>
                      <span className="text-[10px] text-amber-700">{m.p.name}</span>
                    </div>
                  ))}

                  {/* Tasks */}
                  {dt.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => ui.setOpenTaskId(t.id)}
                      className="flex w-full items-center justify-between p-2 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] text-left gap-2"
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <span className={cn("size-2 shrink-0 rounded-full", colorClass(projectById(state, t.projectId)?.color ?? ""))} />
                        <span className={cn("text-xs text-[#171717] truncate", t.status === "done" && "line-through text-[#9CA3AF]")}>
                          {t.title}
                        </span>
                      </div>
                      <PriorityPill priority={t.priority} />
                    </button>
                  ))}

                  {de.length === 0 && dm.length === 0 && dt.length === 0 && (
                    <p className="text-[10px] text-[#A8A29E] italic py-0.5">No scheduled events or deadlines</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Mobile Selected Day Agenda (Visible in Month View on mobile) */}
      {mode === "month" && (
        <div className="sm:hidden rounded-[20px] border border-[#E9E4DC] bg-white p-3.5 shadow-[0_3px_12px_rgba(0,0,0,0.04)] space-y-3">
          {/* Header */}
          <div className="flex items-center justify-between pb-2 border-b border-[#E9E4DC]/80">
            <div className="flex items-center gap-2">
              <div className="flex size-7.5 items-center justify-center rounded-xl bg-[#FAF6EE] text-[#008080] border border-[#E9E4DC]">
                <CalendarIcon className="size-3.5" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-[#171717] leading-tight">
                  {isToday(mobileActiveDate) ? "Today · " : ""}
                  {format(mobileActiveDate, "EEEE, MMM d, yyyy")}
                </h3>
                <p className="text-[10px] text-[#6B7280]">
                  {activeDayEvents.length} meeting{activeDayEvents.length === 1 ? "" : "s"} · {activeDayTasks.length} task{activeDayTasks.length === 1 ? "" : "s"}
                  {activeDayMilestones.length > 0 ? ` · ${activeDayMilestones.length} milestone${activeDayMilestones.length === 1 ? "" : "s"}` : ""}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleOpenCreateMeeting(activeIso)}
                className="h-7 text-[11px] rounded-full px-2.5 gap-1 border-[#E9E4DC] bg-white text-[#171717]"
              >
                <Video className="size-3 text-purple-600" />
                Meeting
              </Button>
              <Button
                size="sm"
                onClick={() => ui.setCreateTaskOpen({ dueDate: activeIso })}
                className="h-7 text-[11px] rounded-full px-2.5 gap-1 bg-[#008080] text-white hover:bg-[#007070]"
              >
                <Plus className="size-3" />
                Task
              </Button>
            </div>
          </div>

          {/* Schedule List */}
          <div className="space-y-2">
            {/* Meetings */}
            {activeDayEvents.map((e) => (
              <div
                key={e.id}
                className="flex items-center justify-between p-2.5 rounded-xl border border-purple-200/80 bg-purple-50/50 gap-2"
              >
                <button
                  type="button"
                  onClick={() => setSelectedEvent(e)}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-purple-100 text-purple-700">
                      <Video className="size-3" />
                    </span>
                    <span className="font-semibold text-xs text-purple-950 truncate">
                      {e.title}
                    </span>
                  </div>
                  <p className="text-[10px] text-purple-700 font-mono mt-0.5 pl-6.5">
                    {formatEventTime(e.startTime, e.endTime)} · {e.location || "Virtual"}
                  </p>
                </button>

                {e.meetingUrl && (
                  <a
                    href={e.meetingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-purple-700 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-purple-800"
                  >
                    <Video className="size-2.5" />
                    Join
                  </a>
                )}
              </div>
            ))}

            {/* Milestones */}
            {activeDayMilestones.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between p-2.5 rounded-xl border border-amber-200 bg-amber-50/60 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Flag className="size-3.5 text-amber-600 shrink-0" />
                  <span className="font-medium text-amber-900 truncate">{m.title}</span>
                </div>
                <span className="text-[10px] text-amber-700 font-medium shrink-0">{m.p.name}</span>
              </div>
            ))}

            {/* Tasks */}
            {activeDayTasks.map((t) => {
              const prj = projectById(state, t.projectId);
              const assignee = memberById(state, t.assigneeId);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => ui.setOpenTaskId(t.id)}
                  className="flex w-full items-center justify-between p-2.5 rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] hover:bg-white text-left transition-colors gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("size-2 shrink-0 rounded-full", colorClass(prj?.color ?? ""))} />
                      <span className={cn("text-xs font-medium truncate text-[#171717]", t.status === "done" && "line-through text-[#9CA3AF]")}>
                        {t.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-[#6B7280] mt-0.5 pl-3.5">
                      {prj && <span className="truncate">{prj.name}</span>}
                      {assignee && <span>· {assignee.name}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <PriorityPill priority={t.priority} />
                    <StatusPill status={t.status} />
                  </div>
                </button>
              );
            })}

            {/* Empty State */}
            {activeDayEvents.length === 0 && activeDayMilestones.length === 0 && activeDayTasks.length === 0 && (
              <div className="py-5 text-center text-xs text-[#6B7280]">
                No meetings or tasks scheduled for this day.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Date Details Popup Dialog */}
      <Dialog open={!!selectedDate} onOpenChange={(open) => !open && setSelectedDate(null)}>
        <DialogContent className="max-w-lg p-0 overflow-hidden rounded-2xl bg-card">
          <DialogHeader className="p-5 border-b bg-muted/20">
            <div className="flex items-center justify-between gap-3 pr-6">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <CalendarIcon className="size-4.5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-semibold leading-tight">
                    {selectedDate ? format(selectedDate, "EEEE, MMMM d, yyyy") : ""}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                    {selectedDayTasks.length} task{selectedDayTasks.length === 1 ? "" : "s"}
                    {selectedDayMilestones.length > 0
                      ? ` · ${selectedDayMilestones.length} milestone${selectedDayMilestones.length === 1 ? "" : "s"}`
                      : ""}
                  </DialogDescription>
                </div>
              </div>
              {selectedIso && (
                <Button
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  onClick={() => {
                    ui.setCreateTaskOpen({ dueDate: selectedIso });
                    setSelectedDate(null);
                  }}
                >
                  <Plus className="size-3.5" />
                  Add task
                </Button>
              )}
            </div>
          </DialogHeader>

          <div className="p-5 max-h-[60vh] overflow-y-auto space-y-4">
            {/* Milestones on this day */}
            {selectedDayMilestones.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Milestones
                </h4>
                <div className="space-y-1.5">
                  {selectedDayMilestones.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl border border-amber-200/50 dark:border-amber-800/50 bg-amber-50/50 dark:bg-amber-950/20 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Flag className="size-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="font-medium text-amber-900 dark:text-amber-200">
                          {m.title}
                        </span>
                      </div>
                      <span className="text-[11px] text-amber-700/80 dark:text-amber-300/80">
                        {m.p.name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tasks on this day */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Tasks Scheduled
              </h4>
              {selectedDayTasks.length === 0 ? (
                <div className="rounded-xl border border-dashed py-8 text-center text-xs text-muted-foreground">
                  No tasks due on this date.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedDayTasks.map((t) => {
                    const prj = projectById(state, t.projectId);
                    const assignee = memberById(state, t.assigneeId);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSelectedDate(null);
                          ui.setOpenTaskId(t.id);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-3 text-left transition-all hover:bg-muted/50 hover:shadow-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "size-2 shrink-0 rounded-full",
                                colorClass(prj?.color ?? ""),
                              )}
                            />
                            <p
                              className={cn(
                                "truncate text-xs font-medium text-foreground",
                                t.status === "done" && "line-through text-muted-foreground",
                              )}
                            >
                              {t.title}
                            </p>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                            {prj && <span className="truncate">{prj.name}</span>}
                            {assignee && (
                              <span className="flex items-center gap-1">
                                <span>•</span>
                                <User className="size-3" />
                                <span>{assignee.name}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <PriorityPill priority={t.priority} />
                          <StatusPill status={t.status} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Selected Meeting Details Modal */}
      <Dialog open={!!selectedEvent} onOpenChange={(open) => !open && setSelectedEvent(null)}>
        <DialogContent className="sm:max-w-md w-full overflow-hidden">
          {selectedEvent && (
            <>
              <DialogHeader className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-purple-100 text-purple-700">
                    <Video className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="truncate text-base">{selectedEvent.title}</DialogTitle>
                    <DialogDescription className="truncate text-xs">
                      {selectedEvent.date} ·{" "}
                      {formatEventTime(selectedEvent.startTime, selectedEvent.endTime)}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-3 py-2 text-xs min-w-0 w-full">
                {selectedEvent.description && (
                  <p className="text-muted-foreground break-words">{selectedEvent.description}</p>
                )}

                <div className="grid grid-cols-2 gap-2 min-w-0 w-full">
                  <div className="min-w-0 rounded-lg border border-[#EAE5D9] bg-[#FAF8F5] p-2">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Time Slot
                    </p>
                    <p className="font-medium truncate">
                      {formatEventTime(selectedEvent.startTime, selectedEvent.endTime)}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-lg border border-[#EAE5D9] bg-[#FAF8F5] p-2">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Location / Mode
                    </p>
                    <p className="font-medium truncate">{selectedEvent.location || "Virtual"}</p>
                  </div>
                </div>

                {selectedEvent.projectId && (
                  <div className="min-w-0 rounded-lg border border-[#EAE5D9] bg-[#FAF8F5] p-2">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Connected Project
                    </p>
                    <p className="font-medium truncate">
                      {projectById(state, selectedEvent.projectId)?.name || selectedEvent.projectId}
                    </p>
                  </div>
                )}

                {selectedEvent.attendeeIds.length > 0 && (
                  <div className="min-w-0">
                    <p className="mb-1 text-muted-foreground">
                      Attendees ({selectedEvent.attendeeIds.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedEvent.attendeeIds.map((id) => {
                        const m = memberById(state, id);
                        return m ? (
                          <span
                            key={id}
                            className="inline-flex max-w-full items-center gap-1 rounded-full border bg-white px-2 py-0.5 text-[11px]"
                          >
                            <MemberAvatar member={m} size="xs" />
                            <span className="truncate">{m.name}</span>
                          </span>
                        ) : null;
                      })}
                    </div>
                  </div>
                )}

                {selectedEvent.meetingUrl && (
                  <div className="min-w-0 rounded-lg border border-purple-200 bg-purple-50/70 p-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-purple-900 font-semibold mb-1">
                      Video Meeting Room
                    </p>
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <span className="min-w-0 flex-1 truncate text-xs font-mono text-purple-950">
                        {selectedEvent.meetingUrl}
                      </span>
                      <a
                        href={selectedEvent.meetingUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-purple-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-purple-800"
                      >
                        <Video className="size-3" />
                        Join Call
                      </a>
                    </div>
                  </div>
                )}

                {linkInput && (
                  <div className="border-t border-[#EAE5D9] pt-2 min-w-0">
                    <p className="mb-1.5 text-[11px] text-muted-foreground font-medium">
                      Sync to your calendar:
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={generateGoogleCalendarUrl(linkInput)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[#E4DEC9] bg-white px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
                      >
                        Google Calendar
                      </a>
                      <a
                        href={generateOutlookCalendarUrl(linkInput)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[#E4DEC9] bg-white px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
                      >
                        Outlook
                      </a>
                      <button
                        type="button"
                        onClick={() => downloadIcsFile(linkInput)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E4DEC9] bg-white px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <Download className="size-3" />
                        Download .ics
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <DialogFooter className="flex w-full items-center justify-between sm:justify-between border-t border-[#EAE5D9] pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleDeleteMeeting(selectedEvent.id)}
                  className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 h-8 text-xs cursor-pointer"
                >
                  <Trash2 className="mr-1 size-3.5" />
                  Cancel meeting
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedEvent(null)}
                  className="h-8 text-xs cursor-pointer"
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* New Meeting Scheduling Dialog */}
      <Dialog open={newMeetingOpen} onOpenChange={setNewMeetingOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Schedule Team Meeting</DialogTitle>
            <DialogDescription>
              Create a workspace calendar meeting, generate a video room, and notify attendees.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSaveMeeting(e)} className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="font-medium">Title</label>
              <Input
                value={meetingTitle}
                onChange={(e) => setMeetingTitle(e.target.value)}
                placeholder="e.g., Team Sync"
                className="h-8.5 text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="font-medium">Date</label>
                <Input
                  type="date"
                  min={new Date().toISOString().slice(0, 10)}
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  className="h-8 text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">Start Time</label>
                <Input
                  type="time"
                  value={meetingStartTime}
                  onChange={(e) => setMeetingStartTime(e.target.value)}
                  className="h-8 text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">End Time</label>
                <Input
                  type="time"
                  value={meetingEndTime}
                  onChange={(e) => setMeetingEndTime(e.target.value)}
                  className="h-8 text-xs"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-medium">Project (optional)</label>
                <Select value={meetingProjectId} onValueChange={setMeetingProjectId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No project</SelectItem>
                    {state.projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="font-medium">Location</label>
                <Input
                  value={meetingLocation}
                  onChange={(e) => setMeetingLocation(e.target.value)}
                  placeholder="Virtual or Room"
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-medium">Video Call Room Link</label>
              <div className="flex gap-1.5">
                <Input
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                  placeholder="https://meet.jit.si/..."
                  className="h-8 text-xs font-mono"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMeetingUrl(generateInstantMeetingUrl(meetingTitle || "sync"))}
                  className="h-8 text-xs shrink-0"
                >
                  Regenerate
                </Button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="font-medium">
                  Attendees ({meetingAttendeeIds.length}/{selectableMembers.length})
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setMeetingAttendeeIds(
                      meetingAttendeeIds.length === selectableMembers.length
                        ? []
                        : selectableMembers.map((m) => m.id),
                    )
                  }
                  className="text-[11px] text-primary hover:underline"
                >
                  {meetingAttendeeIds.length === selectableMembers.length
                    ? "Deselect all"
                    : "Select all (Whole Team)"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1.5 border rounded-lg bg-[#FAF8F5]">
                {selectableMembers.map((m) => {
                  const selected = meetingAttendeeIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setMeetingAttendeeIds((prev) =>
                          selected ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                        )
                      }
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] transition-colors border",
                        selected
                          ? "border-primary bg-primary text-primary-foreground font-medium"
                          : "border-[#E6E2D8] bg-white text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <MemberAvatar member={m} size="xs" />
                      {m.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-medium">Agenda / Description (optional)</label>
              <Textarea
                value={meetingDescription}
                onChange={(e) => setMeetingDescription(e.target.value)}
                placeholder="Meeting objectives, topics to discuss..."
                rows={2}
                className="text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setNewMeetingOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={savingMeeting}>
                {savingMeeting ? "Scheduling…" : "Schedule Meeting"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
