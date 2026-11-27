import { Suspense } from "react";
import { requireSession } from "@/lib/session";
import { Sidebar } from "@/components/sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireSession();
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <Suspense>
        <Sidebar userName={user.name} />
      </Suspense>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
