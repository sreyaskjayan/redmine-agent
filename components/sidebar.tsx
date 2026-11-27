"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bot, Clock, FolderKanban, ListTodo, LogOut } from "lucide-react";
import { cn } from "@/lib/url";

const NAV = [
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/issues", label: "Issues", icon: ListTodo, keepsProject: true },
  { href: "/time", label: "Logged time", icon: Clock, keepsProject: true },
  { href: "/chat", label: "Assistant", icon: Bot },
];

export function Sidebar({ userName }: { userName: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  // Issues and Logged time stay narrowed to the selected project when switching between them.
  const project = new URLSearchParams();
  for (const key of ["project_id", "project_name"]) {
    const value = searchParams.get(key);
    if (value) project.set(key, value);
  }

  async function signOut() {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <aside className="sticky top-0 z-10 flex shrink-0 flex-col border-b border-slate-200 bg-white md:h-dvh md:w-60 md:border-b-0 md:border-r">
      <div className="flex items-center gap-2.5 px-4 py-3 md:px-5 md:py-5">
        <div className="flex size-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
          <Bot className="size-4.5" />
        </div>
        <span className="font-semibold tracking-tight">Redmine Agent</span>
      </div>

      <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-1 md:flex-col md:px-3 md:pb-0">
        {NAV.map(({ href, label, icon: Icon, keepsProject }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          const target = keepsProject && project.size ? `${href}?${project}` : href;
          return (
            <Link
              key={href}
              href={target}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="hidden border-t border-slate-200 p-3 md:block">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
            {initials(userName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{userName}</p>
            <p className="text-xs text-slate-500">Signed in</p>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={signOut}
        className="absolute right-3 top-3 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 md:hidden"
        aria-label="Sign out"
      >
        <LogOut className="size-4" />
      </button>
    </aside>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}
