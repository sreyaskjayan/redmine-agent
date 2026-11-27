import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { pendingActions } from "@/lib/agent";
import { getConversation, getMessages } from "@/lib/conversations";
import { requireSession } from "@/lib/session";
import { Chat } from "../chat";

type Props = { params: Promise<{ id: string }> };

async function load({ params }: Props) {
  const { id } = await params;
  const { user } = await requireSession();
  if (!z.string().uuid().safeParse(id).success) notFound();
  const conversation = getConversation(id, user.id);
  if (!conversation) notFound();
  return conversation;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await load(props)).title };
}

export default async function ConversationPage(props: Props) {
  const conversation = await load(props);
  const messages = getMessages(conversation.id);
  return (
    <Chat
      key={conversation.id}
      conversationId={conversation.id}
      initialMessages={messages}
      initialPending={pendingActions(messages)}
    />
  );
}
