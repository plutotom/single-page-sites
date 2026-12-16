import { NextResponse } from "next/server";
import {
  SantaActionError,
  SantaConfigError,
  updateSiblingWishlist,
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
  const wishlist = typeof input.wishlist === "string" ? input.wishlist : "";

  if (!slotId) {
    return NextResponse.json(
      { ok: false as const, error: "Missing sibling ID." },
      { status: 400 },
    );
  }

  try {
    const exchange = await updateSiblingWishlist({ slotId, pin, wishlist });
    return NextResponse.json({ ok: true as const, exchange });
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
    console.error("Failed to save wishlist", error);
    return NextResponse.json(
      { ok: false as const, error: "Could not save gift ideas right now." },
      { status: 500 },
    );
  }
}
