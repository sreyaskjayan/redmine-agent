import type { Metadata } from "next";
import { IssueFilters } from "@/components/filters";
import { Badge, DataTable, ErrorNote, PageHeader, Pager, ProjectChip } from "@/components/ui";
import { loadIssues, PAGE_SIZE, type SearchParams } from "@/lib/data";

export const metadata: Metadata = { title: "Issues" };

interface Issue {
  id: number;
  subject: string;
  project?: string;
  tracker?: string;
  status?: string;
  priority?: string;
  assigned_to?: string;
  updated_on?: string;
}

export default async function IssuesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const result = await loadIssues(sp);

  return (
    <div className="mx-auto max-w-6xl p-6 lg:p-8">
      <PageHeader title="Issues" description="Most recently updated first." />
      <ProjectChip path="/issues" searchParams={sp} />
      <IssueFilters />
      {result.error !== undefined ? (
        <ErrorNote>{result.error}</ErrorNote>
      ) : (
        <>
          <DataTable<Issue>
            rows={result.data.issues}
            rowKey={(i) => i.id}
            columns={[
              { header: "#", cell: (i) => <span className="tabular-nums text-slate-500">{i.id}</span> },
              { header: "Subject", cell: (i) => <span className="font-medium">{i.subject}</span>, className: "min-w-64" },
              { header: "Project", cell: (i) => i.project, className: "text-slate-600" },
              { header: "Tracker", cell: (i) => i.tracker, className: "text-slate-600" },
              { header: "Status", cell: (i) => <Badge tone="indigo">{i.status}</Badge> },
              { header: "Priority", cell: (i) => <Badge>{i.priority}</Badge> },
              { header: "Assignee", cell: (i) => i.assigned_to, className: "whitespace-nowrap text-slate-600" },
              { header: "Updated", cell: (i) => i.updated_on?.slice(0, 10), className: "whitespace-nowrap tabular-nums text-slate-500" },
            ]}
          />
          <Pager
            path="/issues"
            searchParams={sp}
            offset={result.query.offset}
            count={result.data.issues.length}
            total={result.data.total}
            limit={PAGE_SIZE}
          />
        </>
      )}
    </div>
  );
}
