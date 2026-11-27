import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Bot } from "lucide-react";
import { getSession } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getSession()) redirect("/");
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-slate-50 to-indigo-50/60 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/20">
            <Bot className="size-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Redmine Agent</h1>
          <p className="mt-1 text-sm text-slate-500">Sign in with your Redmine account</p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
