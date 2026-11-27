"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

const input =
  "mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";

export function LoginForm() {
  const router = useRouter();
  const [useKey, setUseKey] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Only the visible credentials are rendered, so only those are sent.
    const credentials = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials),
      });
      if (res.ok) {
        router.replace("/");
        router.refresh();
        return;
      }
      setError((await res.json()).error);
    } catch {
      setError("Could not reach the server");
    }
    setBusy(false);
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <form onSubmit={onSubmit} className="space-y-4">
        {useKey ? (
          <label className="block text-sm font-medium text-slate-700">
            Redmine API key
            <input name="apiKey" type="password" autoComplete="off" required autoFocus className={input} />
          </label>
        ) : (
          <>
            <label className="block text-sm font-medium text-slate-700">
              Username
              <input name="username" autoComplete="username" required autoFocus className={input} />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Password
              <input name="password" type="password" autoComplete="current-password" required className={input} />
            </label>
          </>
        )}

        <p role="alert" className="min-h-5 text-sm text-red-600">
          {error}
        </p>

        <button
          type="submit"
          disabled={busy}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-60"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          Sign in
        </button>
      </form>

      <button
        type="button"
        onClick={() => {
          setUseKey(!useKey);
          setError("");
        }}
        className="mt-4 w-full text-center text-sm text-indigo-600 hover:text-indigo-500"
      >
        {useKey ? "Use username and password instead" : "Use an API key instead"}
      </button>
    </div>
  );
}
