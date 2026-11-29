import { useState } from "react";
import { AlertTriangle, Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import {
  TESTING_PRIORITIES,
  TESTING_STATUSES,
  type TestingIssuePriority,
  type TestingIssueSeverity,
  type TestingIssueStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export function IssueStatusPill({ status }: { status: TestingIssueStatus }) {
  const meta = TESTING_STATUSES.find((s) => s.id === status) ?? TESTING_STATUSES[0]!;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        meta.pill,
      )}
    >
      <span className={cn("size-1.5 rounded-full shrink-0", meta.dot)} />
      {meta.label}
    </span>
  );
}

export function IssuePriorityPill({ priority }: { priority: TestingIssuePriority }) {
  const meta = TESTING_PRIORITIES.find((p) => p.id === priority) ?? TESTING_PRIORITIES[2]!;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap",
        meta.pill,
      )}
    >
      {priority}
    </span>
  );
}

const SEVERITY_STYLE: Record<TestingIssueSeverity, string> = {
  Blocker: "bg-red-100 text-red-800 border-red-200",
  Critical: "bg-rose-50 text-rose-700 border-rose-200",
  Major: "bg-amber-50 text-amber-800 border-amber-200",
  Minor: "bg-sky-50 text-sky-700 border-sky-200",
  Cosmetic: "bg-slate-100 text-slate-600 border-slate-200",
};

export function IssueSeverityPill({ severity }: { severity: TestingIssueSeverity }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap",
        SEVERITY_STYLE[severity] ?? SEVERITY_STYLE.Major,
      )}
    >
      {severity}
    </span>
  );
}

export function TestingSetupBanner() {
  const { state } = useStore();
  const [copied, setCopied] = useState(false);
  if (!state.testingSetupRequired) return null;

  const migrationPath = "supabase/migrations/20261129220000_testing_workspace.sql";

  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3">
        <AlertTriangle className="size-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 space-y-0.5">
          <p className="font-bold">Testing database tables setup required</p>
          <p>
            Run <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">{migrationPath}</code> in your Supabase SQL Editor to persist issues, comments, history, and GitHub connections.
          </p>
        </div>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          void navigator.clipboard?.writeText(migrationPath);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
        className="rounded-full border-amber-300 bg-white text-xs h-8 shrink-0"
      >
        {copied ? <Check className="size-3.5 mr-1 text-emerald-600" /> : <Copy className="size-3.5 mr-1" />}
        {copied ? "Copied path" : "Copy migration path"}
      </Button>
    </div>
  );
}
