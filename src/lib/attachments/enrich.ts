import type { ChatTurn } from "../services/chat";
import { imageForOwner, untrustedExtractForOwner } from "./pipeline";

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
    const images: string[] = [];
    for (const attachment of turn.attachments) {
      if (!attachment.id) continue;
      const block = await untrustedExtractForOwner(userId, attachment.id);
      if (block) blocks.push(block);
      const image = await imageForOwner(userId, attachment.id);
      if (image) images.push(image);
    }
    if (blocks.length === 0 && images.length === 0) {
      next.push(turn);
      continue;
    }
    const content = [turn.content.trim(), ...blocks].filter(Boolean).join("\n\n");
    next.push({ ...turn, content, ...(images.length ? { images } : {}) });
  }
  return next;
}
