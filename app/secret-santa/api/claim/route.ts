import { NextResponse } from "next/server";
import {
  claimOrRevealPerson,
  SantaActionError,
  SantaConfigError,
} from "../../lib/notion-santa";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false as const, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { ok: false as const, error: "Invalid request payload." },
      { status: 400 },
    );
  }

  const input = body as Record<string, unknown>;
  const slotId = typeof input.slotId === "string" ? input.slotId.trim() : "";
  const pin = typeof input.pin === "string" ? input.pin.trim() : undefined;
  const wishlistDraft =
    typeof input.wishlistDraft === "string" ? input.wishlistDraft : undefined;

  if (!slotId) {
    return NextResponse.json(
      { ok: false as const, error: "Missing sibling ID." },
      { status: 400 },
    );
  }

  try {
    const result = await claimOrRevealPerson({ slotId, pin, wishlistDraft });
    return NextResponse.json({ ok: true as const, ...result });
  } catch (error) {
    if (error instanceof SantaConfigError) {
      return NextResponse.json(
        { ok: false as const, error: "Notion Secret Santa DB is not configured." },
        { status: 503 },
      );
    }
    if (error instanceof SantaActionError) {
      return NextResponse.json(
        { ok: false as const, error: error.message },
        { status: error.status },
      );
    }
    console.error("Failed to reveal Secret Santa match", error);
    return NextResponse.json(
      { ok: false as const, error: "Could not load your match right now." },
      { status: 500 },
    );
  }
}
