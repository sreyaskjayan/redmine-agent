import { listConversations } from "@/lib/conversations";
import { requireSession } from "@/lib/session";
import { ConversationList } from "./conversation-list";

export default async function ChatLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireSession();
  const conversations = listConversations(user.id);
  return (
    <div className="flex h-[calc(100dvh-6.5rem)] md:h-dvh">
      <ConversationList conversations={conversations} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
