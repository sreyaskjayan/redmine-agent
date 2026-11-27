"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { MessageSquare, Plus, Trash2 } from "lucide-react";
import type { Conversation } from "@/lib/conversations";
import { cn } from "@/lib/url";

function when(ms: number) {
  const date = new Date(ms);
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function ConversationList({ conversations }: { conversations: Conversation[] }) {
  const pathname = usePathname();
  const router = useRouter();

  async function remove(c: Conversation) {
    if (!window.confirm(`Delete "${c.title}"?`)) return;
    const res = await fetch(`/api/conversations/${c.id}`, { method: "DELETE" });
    if (res.status === 401) return router.replace("/login");
    if (pathname === `/chat/${c.id}`) router.push("/chat");
    router.refresh();
  }

  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white/60 lg:flex">
      <div className="p-3">
        <Link
          href="/chat"
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium shadow-sm hover:bg-slate-50"
        >
          <Plus className="size-4" /> New chat
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-3" aria-label="Past chats">
        {conversations.length === 0 && <p className="px-3 py-2 text-sm text-slate-400">No chats yet</p>}
        {conversations.map((c) => {
          const active = pathname === `/chat/${c.id}`;
          return (
            <div
              key={c.id}
              className={cn(
                "group flex items-center gap-1 rounded-lg pr-1 text-sm",
                active ? "bg-indigo-50 text-indigo-800" : "text-slate-700 hover:bg-slate-100",
              )}
            >
              <Link href={`/chat/${c.id}`} aria-current={active ? "page" : undefined} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2">
                <MessageSquare className="size-3.5 shrink-0 opacity-50" />
                <span className="min-w-0 flex-1 truncate">{c.title}</span>
                <span className="shrink-0 text-xs text-slate-400 group-hover:hidden">{when(c.updatedAt)}</span>
              </Link>
              <button
                type="button"
                onClick={() => remove(c)}
                className="hidden rounded-md p-1 text-slate-400 hover:bg-white hover:text-red-600 group-hover:block focus-visible:block"
                aria-label={`Delete ${c.title}`}
                title="Delete"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
