import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    <div className="flex h-full items-center justify-center text-slate-400" aria-busy="true" aria-label="Loading">
      <Loader2 className="size-5 animate-spin" />
    </div>
  );
}
