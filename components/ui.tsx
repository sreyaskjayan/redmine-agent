import Link from "next/link";
import { AlertCircle, ChevronLeft, ChevronRight, X } from "lucide-react";
import type { ReactNode } from "react";
import type { SearchParams } from "@/lib/data";
import { cn, hrefWith } from "@/lib/url";

export function PageHeader({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function Badge({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "indigo" }) {
  if (!children) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        tone === "indigo" ? "bg-indigo-50 text-indigo-700 ring-indigo-200" : "bg-slate-100 text-slate-700 ring-slate-200",
      )}
    >
      {children}
    </span>
  );
}

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

// Redmine text is rendered as React text nodes, never as HTML.
export function DataTable<T>({ columns, rows, rowKey }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string | number }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-sm">
        <thead className="border-b border-slate-200 bg-slate-50/80 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
          <tr>
            {columns.map((c) => (
              <th key={c.header} scope="col" className="whitespace-nowrap px-4 py-3">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-4 py-12 text-center text-slate-500">
                Nothing found
              </td>
            </tr>
          )}
          {rows.map((row) => (
            <tr key={rowKey(row)} className="transition-colors hover:bg-slate-50">
              {columns.map((c) => (
                <td key={c.header} className={cn("px-4 py-3 align-top", c.className)}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager(props: {
  path: string;
  searchParams: SearchParams;
  offset: number;
  count: number;
  total: number;
  limit: number;
  extra?: ReactNode;
}) {
  const { path, searchParams, offset, count, total, limit, extra } = props;
  const prev = offset > 0 ? hrefWith(path, searchParams, { offset: Math.max(0, offset - limit) || undefined }) : undefined;
  const next = offset + count < total ? hrefWith(path, searchParams, { offset: offset + limit }) : undefined;

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
      <p role="status">
        {count ? `Showing ${offset + 1}–${offset + count} of ${total}` : "Nothing found"}
        {extra}
      </p>
      <div className="flex gap-2">
        <PagerLink href={prev} label="Previous" icon={<ChevronLeft className="size-4" />} />
        <PagerLink href={next} label="Next" icon={<ChevronRight className="size-4" />} iconRight />
      </div>
    </div>
  );
}

function PagerLink({ href, label, icon, iconRight }: { href?: string; label: string; icon: ReactNode; iconRight?: boolean }) {
  const cls =
    "inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium shadow-sm";
  const content = iconRight ? <>{label}{icon}</> : <>{icon}{label}</>;
  if (!href) {
    return (
      <span aria-disabled="true" className={cn(cls, "cursor-not-allowed text-slate-300")}>
        {content}
      </span>
    );
  }
  return (
    <Link href={href} className={cn(cls, "text-slate-700 hover:bg-slate-50")}>
      {content}
    </Link>
  );
}

/** Shows the project the list is narrowed to, with a link that removes it. */
export function ProjectChip({ path, searchParams }: { path: string; searchParams: SearchParams }) {
  if (typeof searchParams.project_id !== "string" || !searchParams.project_id) return null;
  const name = typeof searchParams.project_name === "string" ? searchParams.project_name : `#${searchParams.project_id}`;
  return (
    <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 py-1 pl-3 pr-1 text-sm text-indigo-800">
      <span>
        Project: <strong className="font-semibold">{name}</strong>
      </span>
      <Link
        href={hrefWith(path, searchParams, { project_id: undefined, project_name: undefined, offset: undefined })}
        className="rounded-full p-1 hover:bg-indigo-100"
        aria-label="Show all projects"
        title="Show all projects"
      >
        <X className="size-3.5" />
      </Link>
    </div>
  );
}
