"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, Ban, Bot, Check, CircleAlert, Loader2, X } from "lucide-react";
import type { ChatMessage, PendingAction } from "@/lib/agent";
import type { ChatEvent } from "@/lib/chat-events";
import { cn } from "@/lib/url";

const SUGGESTIONS = [
  "What issues are assigned to me?",
  "How much time did I log last week?",
  "Log 2 hours of development on issue #123 for yesterday",
];

const ACTION_TITLES: Record<string, string> = { create_issue: "Create issue", log_time: "Log time" };

const TOOL_LABELS: Record<string, string> = {
  get_current_user: "Checking your account",
  list_projects: "Listing projects",
  list_issues: "Searching issues",
  get_issue: "Reading issue",
  list_time_entries: "Reading logged time",
  get_lookups: "Loading trackers and activities",
  create_issue: "Creating issue",
  log_time: "Logging time",
};

/** Parses a newline-delimited JSON response as it arrives. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) yield JSON.parse(line) as ChatEvent;
  }
  if (buffer.trim()) yield JSON.parse(buffer) as ChatEvent;
}

export function Chat({
  conversationId,
  initialMessages,
  initialPending,
}: {
  conversationId?: string;
  initialMessages: ChatMessage[];
  initialPending: PendingAction[];
}) {
  const router = useRouter();
  const idRef = useRef(conversationId);
  const [messages, setMessages] = useState(initialMessages);
  const [pending, setPending] = useState(initialPending);
  const [decisions, setDecisions] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState("");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, pending, draft, busy]);

  /** Tool results by call id, to show each tool step as running, done, failed or declined. */
  const results = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of messages) if (m.role === "tool") map.set(m.tool_call_id, typeof m.content === "string" ? m.content : "");
    return map;
  }, [messages]);

  async function run(body: { message: string } | { decisions: Record<string, boolean> }) {
    const before = pending;
    let received = false;
    setBusy(true);
    setError("");
    setPending([]);
    setDecisions({});

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: idRef.current, ...body }),
      });
      if (res.status === 401) return router.replace("/login");
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Chat failed");
      }

      for await (const event of readEvents(res.body)) {
        received = true;
        switch (event.type) {
          case "conversation":
            if (!idRef.current) {
              idRef.current = event.id;
              window.history.replaceState(null, "", `/chat/${event.id}`); // no remount mid-stream
            }
            break;
          case "delta":
            setDraft((d) => d + event.text);
            break;
          case "message":
            setDraft("");
            setMessages((m) => [...m, event.message]);
            break;
          case "pending":
            setPending(event.actions);
            break;
          case "error":
            if (event.signedOut) return router.replace("/login");
            setError(event.error);
            break;
        }
      }
    } catch (e) {
      if (!received) {
        setPending(before);
        if ("message" in body) setInput(body.message);
      }
      setError(e instanceof TypeError ? "Could not reach the server" : e instanceof Error ? e.message : "Chat failed");
    } finally {
      setDraft("");
      setBusy(false);
      router.refresh(); // updates the chat list
    }
  }

  function send(text: string) {
    const message = text.trim();
    if (!message || busy || pending.length) return;
    setInput("");
    run({ message });
  }

  function decide(id: string, approve: boolean) {
    const next = { ...decisions, [id]: approve };
    setDecisions(next);
    // The run continues once every pending action has an answer.
    if (pending.every((p) => p.id in next)) run({ decisions: next });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    send(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(input);
    }
  }

  const visible = messages.filter((m) => m.role === "user" || m.role === "assistant");
  const locked = busy || pending.length > 0;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-6 lg:py-10">
          {visible.length === 0 && !busy && (
            <div className="flex flex-col items-center pt-10 text-center md:pt-20">
              <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
                <Bot className="size-6" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight">How can I help with Redmine?</h1>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                Ask about projects, issues and logged time, or have me create issues and log time. You approve every
                change before it runs.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-sm text-slate-700 shadow-sm hover:border-indigo-300 hover:bg-indigo-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-5">
            {visible.map((m, i) => (
              <Message key={i} message={m} results={results} running={busy} />
            ))}

            {busy && (
              <AssistantRow>
                {draft ? (
                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                    {draft}
                    <span className="ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 animate-pulse bg-indigo-400" />
                  </div>
                ) : (
                  <div className="flex items-center gap-2 pt-0.5 text-sm text-slate-500">
                    <Loader2 className="size-4 animate-spin" /> Thinking…
                  </div>
                )}
              </AssistantRow>
            )}

            {pending.map((p) => (
              <ApprovalCard key={p.id} action={p} decision={decisions[p.id]} onDecide={(ok) => decide(p.id, ok)} />
            ))}

            {error && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}
          </div>
          <div ref={endRef} />
        </div>
      </div>

      <div className="border-t border-slate-200 bg-white/80 backdrop-blur">
        <form onSubmit={onSubmit} className="mx-auto flex max-w-3xl items-end gap-2 px-4 py-3">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder={pending.length ? "Approve or decline the action above to continue" : "Message the assistant…"}
            disabled={locked}
            className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={locked || !input.trim()}
            aria-label="Send"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-40"
          >
            {busy ? <Loader2 className="size-5 animate-spin" /> : <ArrowUp className="size-5" />}
          </button>
        </form>
      </div>
    </div>
  );
}

function AssistantRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-600">
        <Bot className="size-4" />
      </div>
      <div className="min-w-0 flex-1 space-y-2 pt-0.5">{children}</div>
    </div>
  );
}

function Message({ message, results, running }: { message: ChatMessage; results: Map<string, string>; running: boolean }) {
  const text = typeof message.content === "string" ? message.content : "";

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-indigo-600 px-4 py-2.5 text-sm text-white">
          {text}
        </div>
      </div>
    );
  }

  const tools = message.role === "assistant" ? (message.tool_calls ?? []) : [];
  return (
    <AssistantRow>
      {text && <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{text}</div>}
      {tools.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tools.map((tc) => {
            const name = tc.type === "function" ? tc.function.name : tc.type;
            return <ToolStep key={tc.id} name={name} result={results.get(tc.id)} running={running} />;
          })}
        </div>
      )}
    </AssistantRow>
  );
}

function ToolStep({ name, result, running }: { name: string; result?: string; running: boolean }) {
  const state =
    result === undefined
      ? running
        ? "running"
        : "waiting"
      : result.startsWith("The user declined")
        ? "declined"
        : result.startsWith("Error") || result.startsWith("Invalid JSON")
          ? "failed"
          : "done";

  const icon = {
    running: <Loader2 className="size-3 animate-spin" />,
    waiting: <Loader2 className="size-3" />,
    done: <Check className="size-3 text-emerald-600" />,
    failed: <CircleAlert className="size-3 text-red-600" />,
    declined: <Ban className="size-3" />,
  }[state];

  return (
    <span
      title={state === "failed" ? result : name}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs",
        state === "failed" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600",
        state === "declined" && "line-through",
      )}
    >
      {icon}
      {TOOL_LABELS[name] ?? name}
    </span>
  );
}

function ApprovalCard({
  action,
  decision,
  onDecide,
}: {
  action: PendingAction;
  decision?: boolean;
  onDecide: (approve: boolean) => void;
}) {
  const args = action.args && typeof action.args === "object" ? Object.entries(action.args as Record<string, unknown>) : [];
  return (
    <div className="ml-10 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-amber-700">Needs your approval</p>
      <p className="mt-1 font-semibold">{ACTION_TITLES[action.name] ?? action.name}</p>
      {args.length > 0 && (
        <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
          {args.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-slate-500">{key}</dt>
              <dd className="break-words text-slate-800">{typeof value === "string" ? value : JSON.stringify(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => onDecide(true)}
          disabled={decision !== undefined}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-500",
            decision === false && "opacity-40",
          )}
        >
          <Check className="size-4" /> Approve
        </button>
        <button
          type="button"
          onClick={() => onDecide(false)}
          disabled={decision !== undefined}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50",
            decision === true && "opacity-40",
          )}
        >
          <X className="size-4" /> Decline
        </button>
      </div>
    </div>
  );
}
