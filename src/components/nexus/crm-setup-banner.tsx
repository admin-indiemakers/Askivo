import salesCrmSql from "../../../supabase/migrations/20261111103000_sales_crm.sql?raw";
import { useState } from "react";
import { Copy, Database, ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Panel } from "./bits";
import { useStore } from "@/lib/store";

function nexusSqlEditorUrl() {
  try {
    const host = new URL(import.meta.env["VITE_SUPABASE_URL"]).hostname;
    const match = /^([a-z0-9]+)\.supabase\.co$/.exec(host);
    if (match) return `https://supabase.com/dashboard/project/${match[1]}/sql/new`;
  } catch {
    /* Fallback to generic Supabase dashboard */
  }
  return "https://supabase.com/dashboard";
}

export function CrmSetupBanner() {
  const { state, refresh } = useStore();
  const [checking, setChecking] = useState(false);

  if (!state.crmSetupRequired) return null;

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(salesCrmSql);
      toast.success("Sales CRM SQL copied. Paste and run it in your Supabase SQL Editor.");
    } catch {
      toast.error(
        "Could not copy automatically. Open supabase/migrations/20261111103000_sales_crm.sql in the project.",
      );
    }
  };

  const retry = async () => {
    setChecking(true);
    await refresh();
    setChecking(false);
  };

  return (
    <Panel className="mb-5 border-amber-300/80 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30">
      <div className="flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
            <Database className="size-4" />
          </span>
          <div className="min-w-0 space-y-1">
            <h2 className="text-sm font-semibold text-foreground">
              Sales CRM database setup required
            </h2>
            <p className="text-xs text-muted-foreground">
              Run the Sales CRM migration once in your Askivo Supabase SQL Editor to create{" "}
              <code>crm_companies</code>, <code>crm_contacts</code>, <code>crm_deals</code>, and{" "}
              <code>crm_activities</code> with Row-Level Security and Realtime enabled.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void copySql()}>
            <Copy className="size-3.5" />
            Copy CRM SQL
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a href={nexusSqlEditorUrl()} target="_blank" rel="noopener noreferrer">
              Open SQL Editor
              <ExternalLink className="size-3.5" />
            </a>
          </Button>
          <Button
            size="sm"
            className="bg-emerald-600 text-white hover:bg-emerald-700"
            disabled={checking}
            onClick={() => void retry()}
          >
            <RefreshCw className={checking ? "size-3.5 animate-spin" : "size-3.5"} />
            Retry setup check
          </Button>
        </div>
      </div>
    </Panel>
  );
}

