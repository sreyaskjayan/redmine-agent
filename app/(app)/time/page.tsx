import type { Metadata } from "next";
import { TimeFilters } from "@/components/filters";
import { DataTable, ErrorNote, PageHeader, Pager, ProjectChip } from "@/components/ui";
import { loadTimeEntries, PAGE_SIZE, type SearchParams } from "@/lib/data";

export const metadata: Metadata = { title: "Logged time" };

interface TimeEntry {
  id: number;
  date: string;
  hours: number;
  user?: string;
  project?: string;
  issue_id?: number;
  activity?: string;
  comments?: string;
}

const shorten = (text = "") => (text.length > 140 ? `${text.slice(0, 140)}…` : text);

export default async function TimePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const result = await loadTimeEntries(sp);

  return (
    <div className="mx-auto max-w-6xl p-6 lg:p-8">
      <PageHeader title="Logged time" description="Time entries, newest first." />
      <ProjectChip path="/time" searchParams={sp} />
      <TimeFilters />
      {result.error !== undefined ? (
        <ErrorNote>{result.error}</ErrorNote>
      ) : (
        <>
          <DataTable<TimeEntry>
            rows={result.data.entries}
            rowKey={(t) => t.id}
            columns={[
              { header: "Date", cell: (t) => t.date, className: "whitespace-nowrap tabular-nums" },
              { header: "Hours", cell: (t) => <span className="font-medium tabular-nums">{t.hours}</span> },
              { header: "User", cell: (t) => t.user, className: "whitespace-nowrap text-slate-600" },
              { header: "Project", cell: (t) => t.project, className: "text-slate-600" },
              { header: "Issue", cell: (t) => (t.issue_id ? `#${t.issue_id}` : ""), className: "tabular-nums text-slate-500" },
              { header: "Activity", cell: (t) => t.activity, className: "text-slate-600" },
              { header: "Comments", cell: (t) => shorten(t.comments), className: "text-slate-600" },
            ]}
          />
          <Pager
            path="/time"
            searchParams={sp}
            offset={result.query.offset}
            count={result.data.entries.length}
            total={result.data.total}
            limit={PAGE_SIZE}
            extra={
              result.data.entries.length ? (
                <span className="ml-2 text-slate-500">
                  · Hours on this page: <strong className="text-slate-800">{+result.data.hours_on_page.toFixed(2)}</strong>
                </span>
              ) : null
            }
          />
        </>
      )}
    </div>
  );
}
