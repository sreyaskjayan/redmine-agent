import { deleteConversation } from "@/lib/conversations";
import { getSession } from "@/lib/session";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  if (!deleteConversation(id, session.user.id)) return Response.json({ error: "Conversation not found" }, { status: 404 });
  return Response.json({ ok: true });
}
