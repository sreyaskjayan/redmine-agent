import type { Metadata } from "next";
import { Chat } from "./chat";

export const metadata: Metadata = { title: "Assistant" };

export default function NewChatPage() {
  return <Chat key="new" initialMessages={[]} initialPending={[]} />;
}
