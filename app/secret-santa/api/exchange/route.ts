import { NextResponse } from "next/server";
import {
  getPublicExchange,
  SantaActionError,
  SantaConfigError,
} from "../../lib/notion-santa";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const exchange = await getPublicExchange();
    return NextResponse.json({ ok: true as const, exchange });
  } catch (error) {
    if (error instanceof SantaConfigError) {
      return NextResponse.json(
        { ok: false as const, configured: false, error: error.message },
        { status: 503 },
      );
    }
    if (error instanceof SantaActionError) {
      return NextResponse.json(
        { ok: false as const, error: error.message },
        { status: error.status },
      );
    }
    console.error("Failed to load Secret Santa exchange", error);
    return NextResponse.json(
      { ok: false as const, error: "Could not load Secret Santa from Notion." },
      { status: 500 },
    );
  }
}
