"use client";

import { useTransition, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/url";

/** Writes filter changes to the URL; anything other than paging starts again from the first page. */
function useFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  function set(name: string, value: string | undefined) {
    const params = new URLSearchParams(searchParams);
    if (value) params.set(name, value);
    else params.delete(name);
    params.delete("offset");
    const qs = params.toString();
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname));
  }

  return { get: (name: string) => searchParams.get(name) ?? "", set, pending };
}

function Bar({ children, pending }: { children: ReactNode; pending: boolean }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      {children}
      {pending && <Loader2 className="size-4 animate-spin text-slate-400" aria-label="Loading" />}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm shadow-sm hover:bg-slate-50">
      <input
        key={String(checked)} // uncontrolled, remounted when the URL changes (Back, cleared filter)
        type="checkbox"
        defaultChecked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 rounded border-slate-300 accent-indigo-600"
      />
      {label}
    </label>
  );
}

const dateInput =
  "rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";

export function IssueFilters() {
  const f = useFilters();
  const status = f.get("status") || "open";
  return (
    <Bar pending={f.pending}>
      <div role="group" aria-label="Status" className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm">
        {(["open", "closed", "all"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => f.set("status", value === "open" ? undefined : value)}
            className={cn(
              "rounded-md px-3 py-1 text-sm font-medium capitalize transition-colors",
              status === value ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            {value}
          </button>
        ))}
      </div>
      <Toggle label="Assigned to me" checked={f.get("mine") === "true"} onChange={(c) => f.set("mine", c ? "true" : undefined)} />
    </Bar>
  );
}

export function TimeFilters() {
  const f = useFilters();
  return (
    <Bar pending={f.pending}>
      <label className="inline-flex items-center gap-2 text-sm text-slate-600">
        From
        <input key={f.get("from")} type="date" defaultValue={f.get("from")} onChange={(e) => f.set("from", e.target.value)} className={dateInput} />
      </label>
      <label className="inline-flex items-center gap-2 text-sm text-slate-600">
        To
        <input key={f.get("to")} type="date" defaultValue={f.get("to")} onChange={(e) => f.set("to", e.target.value)} className={dateInput} />
      </label>
      <Toggle label="Only my time" checked={f.get("mine") === "true"} onChange={(c) => f.set("mine", c ? "true" : undefined)} />
    </Bar>
  );
}
