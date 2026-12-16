import { NextResponse } from "next/server";
import type { ExclusionPair, ProtectionMode } from "../../draw";
import {
  resetSiblingPinBlindly,
  SantaActionError,
  SantaConfigError,
  updateHostSettings,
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
  const action = typeof input.action === "string" ? input.action : "save";

  try {
    if (action === "resetPin") {
      const slotId = typeof input.slotId === "string" ? input.slotId.trim() : "";
      if (!slotId) {
        return NextResponse.json(
          { ok: false as const, error: "Missing sibling ID." },
          { status: 400 },
        );
      }
      const exchange = await resetSiblingPinBlindly(slotId);
      return NextResponse.json({ ok: true as const, exchange });
    }

    const title = typeof input.title === "string" ? input.title : "";
    const budget = typeof input.budget === "string" ? input.budget : "";
    const exchangeDate =
      typeof input.exchangeDate === "string" ? input.exchangeDate : "";
    const protectionMode: ProtectionMode =
      input.protectionMode === "honor" ? "honor" : "pin";
    const forceReshuffle = Boolean(input.forceReshuffle);

    const exclusions: ExclusionPair[] = Array.isArray(input.exclusions)
      ? input.exclusions.filter(
          (e): e is ExclusionPair =>
            Boolean(e) &&
            typeof e === "object" &&
            typeof (e as ExclusionPair).id === "string" &&
            typeof (e as ExclusionPair).aId === "string" &&
            typeof (e as ExclusionPair).bId === "string",
        )
      : [];

    const names: Array<{ slotId: string; name: string }> = Array.isArray(
      input.names,
    )
      ? input.names
          .filter(
            (n): n is { slotId: string; name: string } =>
              Boolean(n) &&
              typeof n === "object" &&
              typeof (n as { slotId: unknown }).slotId === "string" &&
              typeof (n as { name: unknown }).name === "string",
          )
          .map((n) => ({ slotId: n.slotId.trim(), name: n.name }))
      : [];

    const result = await updateHostSettings({
      title,
      budget,
      exchangeDate,
      protectionMode,
      exclusions,
      names,
      forceReshuffle,
    });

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
    console.error("Failed to update Secret Santa host settings", error);
    return NextResponse.json(
      { ok: false as const, error: "Could not save host settings right now." },
      { status: 500 },
    );
  }
}
