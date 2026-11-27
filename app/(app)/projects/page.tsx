import type { Metadata } from "next";
import Link from "next/link";
import { DataTable, ErrorNote, PageHeader, Pager } from "@/components/ui";
import { loadProjects, PAGE_SIZE, type SearchParams } from "@/lib/data";

export const metadata: Metadata = { title: "Projects" };

interface Project {
  id: number;
  identifier: string;
  name: string;
  description?: string;
}

const shorten = (text = "") => (text.length > 140 ? `${text.slice(0, 140)}…` : text);

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const result = await loadProjects(sp);

  return (
    <div className="mx-auto max-w-6xl p-6 lg:p-8">
      <PageHeader title="Projects" description="Projects you can access. Open one to see its issues." />
      {result.error !== undefined ? (
        <ErrorNote>{result.error}</ErrorNote>
      ) : (
        <>
          <DataTable<Project>
            rows={result.data.projects}
            rowKey={(p) => p.id}
            columns={[
              {
                header: "Name",
                cell: (p) => (
                  <Link
                    href={`/issues?${new URLSearchParams({ project_id: String(p.id), project_name: p.name })}`}
                    className="font-medium text-indigo-600 hover:text-indigo-500 hover:underline"
                  >
                    {p.name}
                  </Link>
                ),
              },
              { header: "Identifier", cell: (p) => <code className="text-xs text-slate-500">{p.identifier}</code> },
              { header: "Description", cell: (p) => <span className="text-slate-600">{shorten(p.description)}</span> },
            ]}
          />
          <Pager
            path="/projects"
            searchParams={sp}
            offset={result.query.offset}
            count={result.data.projects.length}
            total={result.data.total}
            limit={PAGE_SIZE}
          />
        </>
      )}
    </div>
  );
}
