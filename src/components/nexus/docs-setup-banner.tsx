import { useState } from "react";
import { Check, Copy, Database, ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import docsMigrationSql from "../../../supabase/migrations/20261112201500_documents_upload.sql?raw";

const SUPABASE_SQL_EDITOR_URL =
  "https://supabase.com/dashboard/project/bxkwpveewfkywvgjruqc/sql/new";

export function DocsSetupBanner() {
  const { refresh } = useStore();
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(docsMigrationSql);
      setCopied(true);
      toast.success("Documents SQL migration copied to clipboard.");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error(
        "Could not copy automatically. Copy supabase/migrations/20261112201500_documents_upload.sql.",
      );
    }
  };

  const handleRefresh = async () => {
    setChecking(true);
    try {
      await refresh();
      toast.success("Checked documents schema & storage bucket.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50/90 p-4 text-amber-950 shadow-2xs">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-200/80 text-amber-900">
            <Database className="size-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold">Documents Upload &amp; Storage Setup Required</h3>
            <p className="mt-0.5 text-xs text-amber-900/90">
              Your database is still using the read-only{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                public.docs
              </code>{" "}
              schema without storage upload policies. Copy and run{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
                supabase/migrations/20261112201500_documents_upload.sql
              </code>{" "}
              in your Supabase SQL Editor to enable real file uploads, editing, and previews.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void handleCopy()}
            className="h-8 border-amber-300 bg-white text-xs text-amber-950 hover:bg-amber-100"
          >
            {copied ? <Check className="mr-1.5 size-3.5" /> : <Copy className="mr-1.5 size-3.5" />}
            {copied ? "Copied SQL" : "Copy SQL"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            asChild
            className="h-8 border-amber-300 bg-white text-xs text-amber-950 hover:bg-amber-100"
          >
            <a href={SUPABASE_SQL_EDITOR_URL} target="_blank" rel="noreferrer">
              <ExternalLink className="mr-1.5 size-3.5" />
              Open SQL Editor
            </a>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void handleRefresh()}
            disabled={checking}
            className="h-8 bg-amber-900 text-xs text-white hover:bg-amber-800"
          >
            <RefreshCw className={`mr-1.5 size-3.5 ${checking ? "animate-spin" : ""}`} />
            Re-check
          </Button>
        </div>
      </div>
    </div>
  );
}
