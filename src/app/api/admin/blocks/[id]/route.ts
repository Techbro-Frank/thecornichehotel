/**
 * @file DELETE /api/admin/blocks/[id] — cancel a room block
 * @description Cancels every Anli hold booking the block created, then marks
 *   it cancelled in our own table. Best-effort on the Anli side — a hold that
 *   fails to cancel (e.g. already removed by someone in Anli directly) is
 *   logged and skipped rather than blocking the rest.
 */

import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { cancelBooking } from "@/lib/channel-manager";
import { getRoomBlockById, cancelRoomBlock } from "@/lib/room-blocks";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const block = await getRoomBlockById(Number(id));
  if (!block) return NextResponse.json({ error: "Block not found." }, { status: 404 });
  if (block.status === "cancelled") return NextResponse.json({ ok: true });

  const codes: string[] = JSON.parse(block.anli_booking_codes);
  const results = await Promise.allSettled(codes.map((code) => cancelBooking(code, "Admin unblocked")));
  const failed = results.filter((r) => r.status === "rejected").length;

  await cancelRoomBlock(block.id);

  if (failed > 0) {
    return NextResponse.json({
      ok: true,
      warning: `${failed} of ${codes.length} Anli hold(s) couldn't be cancelled automatically — check Anli directly for this date range.`,
    });
  }
  return NextResponse.json({ ok: true });
}
