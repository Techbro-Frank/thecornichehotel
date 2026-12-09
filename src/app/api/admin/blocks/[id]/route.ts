/**
 * @file DELETE /api/admin/blocks/[id] — cancel a website room block
 * @description Marks the block cancelled in our own database so the website
 *   immediately stops subtracting it from live availability. Never touches Anli.
 */

import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getRoomBlockById, cancelRoomBlock } from "@/lib/room-blocks";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const block = await getRoomBlockById(Number(id));
  if (!block) return NextResponse.json({ error: "Block not found." }, { status: 404 });
  if (block.status === "cancelled") return NextResponse.json({ ok: true });

  await cancelRoomBlock(block.id);
  return NextResponse.json({ ok: true });
}
