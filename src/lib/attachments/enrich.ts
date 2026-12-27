import type { ChatTurn } from "../services/chat";
import { untrustedExtractForOwner } from "./pipeline";

export async function enrichHistoryWithAttachments(
  history: ChatTurn[],
  userId: string,
): Promise<ChatTurn[]> {
  const next: ChatTurn[] = [];
  for (const turn of history) {
    if (turn.role !== "user" || !turn.attachments?.length) {
      next.push(turn);
      continue;
    }
    const blocks: string[] = [];
    for (const attachment of turn.attachments) {
      if (!attachment.id) continue;
      const block = await untrustedExtractForOwner(userId, attachment.id);
      if (block) blocks.push(block);
    }
    if (blocks.length === 0) {
      next.push(turn);
      continue;
    }
    const content = [turn.content.trim(), ...blocks].filter(Boolean).join("\n\n");
    next.push({ ...turn, content });
  }
  return next;
}
