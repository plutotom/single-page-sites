"use client";

import Link from "next/link";
import { useState } from "react";
import {
  createInitialExchangeState,
  generateSecretSantaAssignments,
  type ExchangeState,
  type ExclusionPair,
  type ProtectionMode,
} from "./draw";
import type { PublicExchange, PublicParticipant } from "./lib/notion-santa";

type ViewTab = "sibling" | "host";

type RevealedMatch = {
  giverSlotId: string;
  giverName: string;
  giverWishlist: string;
  recipientName: string;
  recipientWishlist: string;
  verifiedPin: string;
};

function toPublicFromLocal(local: ExchangeState): PublicExchange {
  return {
    title: local.title,
    budget: local.budget,
    exchangeDate: local.exchangeDate,
    protectionMode: local.protectionMode,
    exclusions: local.exclusions,
    participants: local.participants.map((p) => ({
      slotId: p.id,
      name: p.name,
      wishlist: p.wishlist,
      claimed: p.claimed,
      hasPin: p.pin !== null,
    })),
  };
}

export function SecretSantaMockup({
  initialNotionExchange = null,
}: Readonly<{
  initialNotionExchange?: PublicExchange | null;
}>) {
  const isNotionBacked = initialNotionExchange !== null;

  const [localState, setLocalState] = useState<ExchangeState>(() =>
    createInitialExchangeState(),
  );
  const [notionExchange, setNotionExchange] = useState<PublicExchange | null>(
    initialNotionExchange,
  );

  const [activeTab, setActiveTab] = useState<ViewTab>("sibling");
  const [showWalkthrough, setShowWalkthrough] = useState(!isNotionBacked);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [revealedMatch, setRevealedMatch] = useState<RevealedMatch | null>(
    null,
  );
  const [isBlurred, setIsBlurred] = useState(false);

  const exchange: PublicExchange = isNotionBacked
    ? notionExchange!
    : toPublicFromLocal(localState);

  const claimedCount = exchange.participants.filter((p) => p.claimed).length;
  const totalCount = exchange.participants.length || 1;
  const progressPercent = Math.round((claimedCount / totalCount) * 100);

  const selectedParticipant =
    exchange.participants.find((p) => p.slotId === selectedSlotId) ?? null;

  function ensureFreshLocalAssignments(
    current: ExchangeState,
  ): Record<string, string> {
    if (current.hasRandomized) return current.assignments;
    return (
      generateSecretSantaAssignments(
        current.participants.map((p) => p.id),
        current.exclusions,
      ) ?? current.assignments
    );
  }

  function handleSelectSibling(slotId: string) {
    setSelectedSlotId(slotId);
    setRevealedMatch(null);
    setIsBlurred(false);
  }

  function handleClearSelection() {
    setSelectedSlotId(null);
    setRevealedMatch(null);
    setIsBlurred(false);
  }

  async function handleClaimOrUnlock(
    slotId: string,
    enteredPin: string,
    wishlistDraft?: string,
  ): Promise<string | null> {
    if (isNotionBacked) {
      try {
        const response = await fetch("/secret-santa/api/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slotId,
            pin: enteredPin,
            wishlistDraft,
          }),
        });
        const data = (await response.json()) as {
          ok: boolean;
          error?: string;
          exchange?: PublicExchange;
          recipient?: { slotId: string; name: string; wishlist: string };
        };
        if (!response.ok || !data.ok || !data.exchange || !data.recipient) {
          return data.error ?? "Could not reveal your person.";
        }
        setNotionExchange(data.exchange);
        const updatedGiver = data.exchange.participants.find(
          (p) => p.slotId === slotId,
        );
        setRevealedMatch({
          giverSlotId: slotId,
          giverName: updatedGiver?.name ?? "Friend",
          giverWishlist: updatedGiver?.wishlist ?? "",
          recipientName: data.recipient.name,
          recipientWishlist: data.recipient.wishlist,
          verifiedPin: enteredPin,
        });
        setIsBlurred(false);
        return null;
      } catch {
        return "Network error while contacting Notion. Try again.";
      }
    }

    const target = localState.participants.find((p) => p.id === slotId);
    if (!target) return "Person not found.";

    if (localState.protectionMode === "pin") {
      if (!/^\d{4}$/.test(enteredPin)) {
        return "Enter a 4-digit PIN.";
      }
      if (target.claimed && target.pin !== null && target.pin !== enteredPin) {
        return "Wrong PIN for this person.";
      }
    }

    const nextAssignments = ensureFreshLocalAssignments(localState);
    const nextWishlist =
      wishlistDraft !== undefined ? wishlistDraft.trim() : target.wishlist;

    const nextState: ExchangeState = {
      ...localState,
      hasRandomized: true,
      assignments: nextAssignments,
      participants: localState.participants.map((p) => {
        if (p.id !== slotId) return p;
        return {
          ...p,
          claimed: true,
          pin:
            localState.protectionMode === "pin"
              ? (p.pin ?? enteredPin)
              : p.pin,
          wishlist: nextWishlist,
        };
      }),
    };
    setLocalState(nextState);

    const recipientId = nextAssignments[slotId];
    const recipient = nextState.participants.find((p) => p.id === recipientId);
    if (!recipient) return "Assigned recipient not found.";

    setRevealedMatch({
      giverSlotId: slotId,
      giverName: target.name.trim() || "Friend",
      giverWishlist: nextWishlist,
      recipientName: recipient.name.trim() || "Unnamed",
      recipientWishlist: recipient.wishlist,
      verifiedPin: enteredPin,
    });
    setIsBlurred(false);
    return null;
  }

  async function handleSaveWishlist(
    slotId: string,
    wishlist: string,
    verifiedPin: string,
  ): Promise<string | null> {
    if (isNotionBacked) {
      try {
        const response = await fetch("/secret-santa/api/wishlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slotId, pin: verifiedPin, wishlist }),
        });
        const data = (await response.json()) as {
          ok: boolean;
          error?: string;
          exchange?: PublicExchange;
        };
        if (!response.ok || !data.ok || !data.exchange) {
          return data.error ?? "Could not save gift ideas.";
        }
        setNotionExchange(data.exchange);
        setRevealedMatch((prev) =>
          prev && prev.giverSlotId === slotId
            ? { ...prev, giverWishlist: wishlist.trim() }
            : prev,
        );
        return null;
      } catch {
        return "Network error while saving gift ideas.";
      }
    }

    setLocalState((prev) => ({
      ...prev,
      participants: prev.participants.map((p) =>
        p.id === slotId ? { ...p, wishlist: wishlist.trim() } : p,
      ),
    }));
    setRevealedMatch((prev) =>
      prev && prev.giverSlotId === slotId
        ? { ...prev, giverWishlist: wishlist.trim() }
        : prev,
    );
    return null;
  }

  function handleSimulateOthers() {
    if (isNotionBacked) return;
    setLocalState((prev) => {
      const nextAssignments = ensureFreshLocalAssignments(prev);
      return {
        ...prev,
        hasRandomized: true,
        assignments: nextAssignments,
        participants: prev.participants.map((p, index) => {
          if (p.claimed || index < 3) return p;
          return {
            ...p,
            claimed: true,
            pin: p.pin ?? "0000",
          };
        }),
      };
    });
  }

  function handleResetDemo() {
    if (isNotionBacked) return;
    setLocalState(createInitialExchangeState());
    setSelectedSlotId(null);
    setRevealedMatch(null);
    setIsBlurred(false);
    setActiveTab("sibling");
  }

  function handleSwitchTab(nextTab: ViewTab) {
    setActiveTab(nextTab);
    if (nextTab === "host") {
      setSelectedSlotId(null);
      setRevealedMatch(null);
      setIsBlurred(false);
    }
  }

  return (
    <main>
      <div className="mx-auto flex min-h-screen w-full max-w-[460px] bg-[#141414] sm:items-center sm:justify-center sm:p-4">
        <section className="ss-phone relative flex w-full flex-col overflow-hidden sm:rounded-[2.2rem]">
          <header className="flex items-center justify-between border-b border-(--ss-line) bg-[#1c1c1c]/90 px-5 py-4 backdrop-blur-xl">
            <Link
              href="/"
              className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-(--ss-muted) hover:text-(--ss-text)"
            >
              Home
            </Link>
            <h1 className="text-lg font-bold tracking-[-0.02em] text-(--ss-text)">
              Secret Santa
            </h1>
            <button
              type="button"
              onClick={() =>
                handleSwitchTab(activeTab === "sibling" ? "host" : "sibling")
              }
              className="ss-chip cursor-pointer transition hover:border-(--ss-accent)"
            >
              {activeTab === "sibling" ? "Host setup →" : "← Sibling view"}
            </button>
          </header>

          <div className="flex flex-1 flex-col gap-4 px-5 pb-8 pt-4">
            {/* Status & Walkthrough Bar */}
            <div className="ss-tile flex flex-col gap-2.5 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`ss-chip ${
                    isNotionBacked ? "ss-chip-accent" : "ss-chip-gold"
                  }`}
                >
                  {isNotionBacked
                    ? "Live · Synced with Notion"
                    : "Temporary UI Mockup · No DB yet"}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowWalkthrough((v) => !v)}
                    className="text-xs font-semibold text-(--ss-muted) underline decoration-(--ss-line-strong) underline-offset-2 hover:text-(--ss-text)"
                  >
                    {showWalkthrough ? "Hide notes" : "How it works"}
                  </button>
                  {!isNotionBacked ? (
                    <button
                      type="button"
                      onClick={handleResetDemo}
                      className="text-xs font-semibold text-(--ss-accent-strong) hover:underline"
                    >
                      Reset
                    </button>
                  ) : null}
                </div>
              </div>

              {showWalkthrough ? (
                <div className="space-y-1.5 text-xs leading-relaxed text-(--ss-muted)">
                  <p>
                    <strong className="text-(--ss-text)">1. Sibling flow:</strong>{" "}
                    Pick your name and tap{" "}
                    <span className="text-(--ss-accent-strong)">
                      Give me my person
                    </span>
                    .
                  </p>
                  <p>
                    <strong className="text-(--ss-text)">2. Blind host:</strong>{" "}
                    Use <span className="text-(--ss-text)">Host setup</span> to
                    edit all 8 names, add exclusions, or reshuffle without
                    seeing pairings.
                  </p>
                  <p>
                    <strong className="text-(--ss-text)">
                      {isNotionBacked ? "3. Saved in Notion:" : "3. Local only:"}
                    </strong>{" "}
                    {isNotionBacked
                      ? "All claims, PINs, wishlists, and sealed matches are saved in your Notion database."
                      : "Running locally until the Notion database ID is connected."}
                  </p>
                </div>
              ) : null}
            </div>

            {activeTab === "sibling" ? (
              <div className="ss-slide-in flex flex-1 flex-col gap-4" key="sibling">
                {/* Summary Banner */}
                <section className="ss-card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-(--ss-muted-soft)">
                        8-Sibling Exchange
                      </p>
                      <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-(--ss-text)">
                        {exchange.title}
                      </h2>
                    </div>
                    <span className="ss-chip ss-chip-accent">
                      {claimedCount}/{exchange.participants.length} claimed
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="ss-chip">{exchange.budget}</span>
                    <span className="ss-chip">{exchange.exchangeDate}</span>
                  </div>

                  <div className="ss-bar-track mt-4" aria-hidden="true">
                    <div
                      className="ss-bar-fill"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </section>

                {/* Core Interactive Area */}
                {selectedParticipant === null ? (
                  <SiblingPicker
                    participants={exchange.participants}
                    onSelect={handleSelectSibling}
                  />
                ) : revealedMatch &&
                  revealedMatch.giverSlotId === selectedParticipant.slotId ? (
                  <MatchRevealCard
                    key={revealedMatch.giverSlotId}
                    match={revealedMatch}
                    budget={exchange.budget}
                    exchangeDate={exchange.exchangeDate}
                    isBlurred={isBlurred}
                    onToggleBlur={() => setIsBlurred((b) => !b)}
                    onDone={handleClearSelection}
                    onSaveWishlist={(next) =>
                      handleSaveWishlist(
                        revealedMatch.giverSlotId,
                        next,
                        revealedMatch.verifiedPin,
                      )
                    }
                  />
                ) : (
                  <VerifyAndDrawCard
                    key={selectedParticipant.slotId}
                    participant={selectedParticipant}
                    onBack={handleClearSelection}
                    onSubmit={(wishlist) =>
                      handleClaimOrUnlock(
                        selectedParticipant.slotId,
                        "",
                        wishlist,
                      )
                    }
                  />
                )}

                {/* Progress Strip (matches remain hidden) */}
                <DrawProgressCard
                  participants={exchange.participants}
                  claimedCount={claimedCount}
                  showDemoHelper={!isNotionBacked}
                  onSimulateOthers={handleSimulateOthers}
                />
              </div>
            ) : (
              <HostSetupPanel
                key="host-panel"
                exchange={exchange}
                isNotionBacked={isNotionBacked}
                onSaveNotion={async (payload) => {
                  try {
                    const response = await fetch("/secret-santa/api/host", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "save", ...payload }),
                    });
                    const data = (await response.json()) as {
                      ok: boolean;
                      error?: string;
                      exchange?: PublicExchange;
                      didReshuffle?: boolean;
                    };
                    if (!response.ok || !data.ok || !data.exchange) {
                      return {
                        ok: false as const,
                        error: data.error ?? "Failed to update settings.",
                      };
                    }
                    setNotionExchange(data.exchange);
                    return {
                      ok: true as const,
                      didReshuffle: Boolean(data.didReshuffle),
                    };
                  } catch {
                    return {
                      ok: false as const,
                      error:
                        "Could not reach the server. Make sure the Next.js server is running and try again.",
                    };
                  }
                }}
                localState={localState}
                onChangeLocalState={setLocalState}
                onDone={() => handleSwitchTab("sibling")}
              />
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function SiblingPicker({
  participants,
  onSelect,
}: Readonly<{
  participants: PublicParticipant[];
  onSelect: (slotId: string) => void;
}>) {
  return (
    <section className="ss-card p-5">
      <p className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-(--ss-muted-soft)">
        Step 1 · Pick your name
      </p>
      <h3 className="mt-1 text-lg font-bold tracking-[-0.02em] text-(--ss-text)">
        Who are you?
      </h3>
      <p className="mt-1 text-xs text-(--ss-muted)">
        Tap your own name to claim or re-open your Secret Santa match.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        {participants.map((person) => (
          <button
            key={person.slotId}
            type="button"
            onClick={() => onSelect(person.slotId)}
            className="ss-tile flex min-h-[58px] cursor-pointer flex-col items-start justify-center px-3.5 py-2.5 text-left transition hover:border-(--ss-accent)"
          >
            <span className="text-sm font-bold text-(--ss-text)">
              {person.name.trim() || "Unnamed"}
            </span>
            <span
              className={`mt-1 text-[0.68rem] font-semibold ${
                person.claimed
                  ? "text-(--ss-gold)"
                  : "text-(--ss-accent-strong)"
              }`}
            >
              {person.claimed ? "Claimed · tap to peek" : "Ready to draw"}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function VerifyAndDrawCard({
  participant,
  onBack,
  onSubmit,
}: Readonly<{
  participant: PublicParticipant;
  onBack: () => void;
  onSubmit: (wishlistDraft?: string) => Promise<string | null>;
}>) {
  const [wishlistDraft, setWishlistDraft] = useState(participant.wishlist);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFirstDraw = !participant.claimed;
  const displayName = participant.name.trim() || "Friend";

  async function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    const err = await onSubmit(isFirstDraw ? wishlistDraft : undefined);
    setIsSubmitting(false);
    if (err) {
      setError(err);
    }
  }

  return (
    <section className="ss-card ss-slide-in p-5">
      <button
        type="button"
        onClick={onBack}
        className="text-xs font-semibold text-(--ss-muted) hover:text-(--ss-text)"
      >
        ← Pick someone else
      </button>

      <div className="mt-3">
        <span
          className={`ss-chip ${
            isFirstDraw ? "ss-chip-accent" : "ss-chip-gold"
          }`}
        >
          {isFirstDraw ? "First-time draw" : "Already claimed"}
        </span>
        <h3 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-(--ss-text)">
          Hey, {displayName}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-(--ss-muted)">
          {isFirstDraw
            ? `Confirm you're ${displayName} so nobody else's match gets spoiled.`
            : `Confirm you're ${displayName} to view your match again.`}
        </p>
      </div>

      <form onSubmit={handleFormSubmit} className="mt-4 flex flex-col gap-3.5">

        {isFirstDraw ? (
          <div>
            <label
              htmlFor="ss-first-wishlist"
              className="mb-1.5 block text-[0.7rem] font-bold uppercase tracking-[0.1em] text-(--ss-muted)"
            >
              Optional gift ideas for whoever gets you
            </label>
            <textarea
              id="ss-first-wishlist"
              rows={2}
              value={wishlistDraft}
              onChange={(e) => setWishlistDraft(e.target.value)}
              placeholder="Coffee, sizes, hobbies, or leave blank..."
              className="ss-input resize-none text-sm"
              disabled={isSubmitting}
            />
          </div>
        ) : null}

        {error ? (
          <p className="text-xs font-semibold text-(--ss-berry)" role="alert">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitting}
          className="ss-pill-button w-full cursor-pointer"
        >
          {isSubmitting
            ? "Opening..."
            : isFirstDraw
              ? "Give me my person"
              : "Show my person"}
        </button>
      </form>
    </section>
  );
}

function MatchRevealCard({
  match,
  budget,
  exchangeDate,
  isBlurred,
  onToggleBlur,
  onDone,
  onSaveWishlist,
}: Readonly<{
  match: RevealedMatch;
  budget: string;
  exchangeDate: string;
  isBlurred: boolean;
  onToggleBlur: () => void;
  onDone: () => void;
  onSaveWishlist: (next: string) => Promise<string | null>;
}>) {
  const [draft, setDraft] = useState(match.giverWishlist);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const isDirty = draft.trim() !== match.giverWishlist.trim();

  async function handleSave() {
    if (isSaving) return;
    setIsSaving(true);
    setSaveMessage(null);
    const err = await onSaveWishlist(draft);
    setIsSaving(false);
    setSaveMessage(err ?? "Saved!");
  }

  return (
    <section className="ss-slide-in flex flex-col gap-3.5">
      <div className="ss-reveal-card p-5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onDone}
            className="text-xs font-semibold text-(--ss-muted) hover:text-(--ss-text)"
          >
            ← Done · Hide screen
          </button>
          <button
            type="button"
            onClick={onToggleBlur}
            className="ss-chip cursor-pointer hover:border-(--ss-accent)"
          >
            {isBlurred ? "Unblur name" : "Blur screen"}
          </button>
        </div>

        <div className="mt-5 text-center">
          <p className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-(--ss-accent-strong)">
            {match.giverName}&apos;s Secret Santa person
          </p>
          <p
            className={`mt-2 text-3xl font-bold tracking-[-0.04em] text-(--ss-text) transition ${
              isBlurred ? "select-none blur-md" : ""
            }`}
          >
            {match.recipientName}
          </p>
          <div className="mt-3 flex justify-center gap-2">
            <span className="ss-chip ss-chip-gold">{budget}</span>
            <span className="ss-chip">{exchangeDate}</span>
          </div>
        </div>

        <div className="ss-tile mt-5 p-3.5">
          <p className="text-[0.68rem] font-bold uppercase tracking-[0.12em] text-(--ss-muted)">
            Gift ideas from {match.recipientName}
          </p>
          <p
            className={`mt-1.5 text-sm leading-relaxed text-(--ss-text) transition ${
              isBlurred ? "select-none blur-sm" : ""
            }`}
          >
            {match.recipientWishlist.trim()
              ? match.recipientWishlist
              : `${match.recipientName} hasn't added gift ideas yet.`}
          </p>
        </div>
      </div>

      <div className="ss-card flex flex-col gap-2.5 p-5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="ss-own-wishlist"
            className="text-xs font-bold uppercase tracking-[0.1em] text-(--ss-muted)"
          >
            Your gift ideas (for whoever got you)
          </label>
          {saveMessage ? (
            <span className="text-[0.7rem] font-bold text-(--ss-accent-strong)">
              {saveMessage}
            </span>
          ) : null}
        </div>
        <textarea
          id="ss-own-wishlist"
          rows={2}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setSaveMessage(null);
          }}
          placeholder="Add shirt size, favorite snacks, links, or ideas..."
          className="ss-input resize-none text-sm"
        />
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || !isDirty}
          className="ss-secondary-button cursor-pointer text-xs disabled:opacity-45"
        >
          {isSaving ? "Saving..." : "Save gift ideas"}
        </button>
      </div>
    </section>
  );
}

function DrawProgressCard({
  participants,
  claimedCount,
  showDemoHelper,
  onSimulateOthers,
}: Readonly<{
  participants: PublicParticipant[];
  claimedCount: number;
  showDemoHelper: boolean;
  onSimulateOthers: () => void;
}>) {
  const unclaimedOthersCount = participants
    .slice(3)
    .filter((person) => !person.claimed).length;

  return (
    <section className="ss-card p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-[0.1em] text-(--ss-muted)">
          Draw status (who got who stays hidden)
        </p>
        <span className="text-xs font-bold text-(--ss-text)">
          {claimedCount}/{participants.length}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {participants.map((person) => (
          <span
            key={person.slotId}
            className={`ss-chip ${person.claimed ? "ss-chip-accent" : ""}`}
          >
            <span>{person.name.trim() || "Unnamed"}</span>
            <span className="opacity-75">
              {person.claimed ? "✓" : "· waiting"}
            </span>
          </span>
        ))}
      </div>

      {showDemoHelper && unclaimedOthersCount > 0 ? (
        <div className="mt-4 border-t border-(--ss-line) pt-3">
          <button
            type="button"
            onClick={onSimulateOthers}
            className="ss-secondary-button w-full cursor-pointer text-xs"
          >
            Demo helper: mark remaining siblings (4–8) as claimed
          </button>
        </div>
      ) : null}
    </section>
  );
}

function HostSetupPanel({
  exchange,
  isNotionBacked,
  onSaveNotion,
  localState,
  onChangeLocalState,
  onDone,
}: Readonly<{
  exchange: PublicExchange;
  isNotionBacked: boolean;
  onSaveNotion: (payload: {
    title: string;
    budget: string;
    exchangeDate: string;
    protectionMode: ProtectionMode;
    exclusions: ExclusionPair[];
    names: Array<{ slotId: string; name: string }>;
    forceReshuffle?: boolean;
  }) => Promise<{ ok: true; didReshuffle: boolean } | { ok: false; error: string }>;
  localState: ExchangeState;
  onChangeLocalState: React.Dispatch<React.SetStateAction<ExchangeState>>;
  onDone: () => void;
}>) {
  const [title, setTitle] = useState(exchange.title);
  const [budget, setBudget] = useState(exchange.budget);
  const [exchangeDate, setExchangeDate] = useState(exchange.exchangeDate);
  const [names, setNames] = useState<Record<string, string>>(() =>
    Object.fromEntries(exchange.participants.map((p) => [p.slotId, p.name])),
  );
  const [exclusions, setExclusions] = useState<ExclusionPair[]>(
    exchange.exclusions,
  );
  const [exclA, setExclA] = useState(exchange.participants[0]?.slotId ?? "p1");
  const [exclB, setExclB] = useState(exchange.participants[1]?.slotId ?? "p2");
  const [isBusy, setIsBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  const nameById = new Map(
    exchange.participants.map((p) => [
      p.slotId,
      (names[p.slotId] ?? p.name).trim() || "Unnamed",
    ]),
  );

  function handleAddExclusion() {
    if (exclA === exclB) {
      setStatusMessage({
        tone: "error",
        text: "Pick two different siblings for an exclusion rule.",
      });
      return;
    }
    const alreadyExists = exclusions.some(
      (rule) =>
        (rule.aId === exclA && rule.bId === exclB) ||
        (rule.aId === exclB && rule.bId === exclA),
    );
    if (alreadyExists) {
      setStatusMessage({
        tone: "error",
        text: "That exclusion rule is already added.",
      });
      return;
    }

    const nextRules = [
      ...exclusions,
      { id: `${exclA}-${exclB}`, aId: exclA, bId: exclB },
    ];
    const valid = generateSecretSantaAssignments(
      exchange.participants.map((p) => p.slotId),
      nextRules,
    );
    if (!valid) {
      setStatusMessage({
        tone: "error",
        text: "Too many exclusions — no valid Secret Santa draw would exist.",
      });
      return;
    }

    setExclusions(nextRules);
    setStatusMessage({
      tone: "ok",
      text: "Exclusion staged. Save or reshuffle below to apply.",
    });
  }

  function handleRemoveExclusion(ruleId: string) {
    setExclusions((prev) => prev.filter((r) => r.id !== ruleId));
    setStatusMessage(null);
  }

  async function handleSaveOrReshuffle(forceReshuffle: boolean) {
    if (isBusy) return;
    const nameList = exchange.participants.map((p) => ({
      slotId: p.slotId,
      name: (names[p.slotId] ?? p.name).trim() || p.name,
    }));

    if (isNotionBacked) {
      setIsBusy(true);
      setStatusMessage(null);
      const result = await onSaveNotion({
        title,
        budget,
        exchangeDate,
        protectionMode: "honor",
        exclusions,
        names: nameList,
        forceReshuffle,
      });
      setIsBusy(false);
      if (!result.ok) {
        setStatusMessage({ tone: "error", text: result.error });
        return;
      }
      setStatusMessage({
        tone: "ok",
        text: result.didReshuffle
          ? "Fresh blind draw locked in Notion (0/8 claimed). Pairings stay hidden."
          : "Saved to Notion without changing existing matches.",
      });
      return;
    }

    const exclusionsChanged =
      JSON.stringify(
        [...localState.exclusions]
          .map((e) => [e.aId, e.bId].sort().join("-"))
          .sort(),
      ) !==
      JSON.stringify(
        [...exclusions].map((e) => [e.aId, e.bId].sort().join("-")).sort(),
      );

    const shouldReshuffle = forceReshuffle || exclusionsChanged;
    const nextAssignments = shouldReshuffle
      ? generateSecretSantaAssignments(
          localState.participants.map((p) => p.id),
          exclusions,
        )
      : localState.assignments;

    if (!nextAssignments) {
      setStatusMessage({
        tone: "error",
        text: "Too many exclusions — remove one first.",
      });
      return;
    }

    const nameMap = new Map(nameList.map((n) => [n.slotId, n.name]));
    onChangeLocalState((prev) => ({
      ...prev,
      title: title.trim() || prev.title,
      budget: budget.trim() || prev.budget,
      exchangeDate: exchangeDate.trim() || prev.exchangeDate,
      protectionMode: "honor",
      exclusions,
      assignments: nextAssignments,
      hasRandomized: prev.hasRandomized || shouldReshuffle,
      participants: prev.participants.map((p) => ({
        ...p,
        name: nameMap.get(p.id) ?? p.name,
        ...(shouldReshuffle ? { claimed: false, pin: null } : {}),
      })),
    }));

    setStatusMessage({
      tone: "ok",
      text: shouldReshuffle
        ? "Fresh blind draw locked (0/8 claimed). Pairings remain hidden from you."
        : "Saved locally without changing existing matches.",
    });
  }

  return (
    <div className="ss-slide-in flex flex-col gap-4" key="host">
      <section className="ss-card p-5">
        <span className="ss-chip ss-chip-accent">Blind Host Mode</span>
        <h2 className="mt-2 text-lg font-bold tracking-[-0.02em] text-(--ss-text)">
          Set up without spoiling yourself
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-(--ss-muted)">
          Host controls edit the roster, rules, and shuffle. Pairings are never
          displayed here so you stay in the dark just like everyone else.
        </p>
      </section>

      <section className="ss-card flex flex-col gap-3 p-5">
        <p className="text-xs font-bold uppercase tracking-[0.1em] text-(--ss-muted)">
          Event details
        </p>
        <div className="grid gap-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Exchange title"
            placeholder="Exchange title"
            className="ss-input"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              aria-label="Budget"
              placeholder="Budget (e.g. $35)"
              className="ss-input"
            />
            <input
              type="text"
              value={exchangeDate}
              onChange={(e) => setExchangeDate(e.target.value)}
              aria-label="Exchange date"
              placeholder="Exchange date"
              className="ss-input"
            />
          </div>
        </div>
      </section>

      <section className="ss-card flex flex-col gap-3 p-5">
        <p className="text-xs font-bold uppercase tracking-[0.1em] text-(--ss-muted)">
          The 8 siblings
        </p>
        <div className="grid grid-cols-2 gap-2">
          {exchange.participants.map((person, index) => (
            <input
              key={person.slotId}
              type="text"
              value={names[person.slotId] ?? ""}
              onChange={(e) =>
                setNames((prev) => ({
                  ...prev,
                  [person.slotId]: e.target.value,
                }))
              }
              aria-label={`Sibling ${index + 1} name`}
              placeholder={`Sibling ${index + 1}`}
              className="ss-input text-sm"
            />
          ))}
        </div>
      </section>

      <section className="ss-card flex flex-col gap-3 p-5">
        <p className="text-xs font-bold uppercase tracking-[0.1em] text-(--ss-muted)">
          Exclusions (optional: spouses / last year)
        </p>
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <select
            value={exclA}
            onChange={(e) => setExclA(e.target.value)}
            aria-label="First person to exclude"
            className="ss-input text-xs"
          >
            {exchange.participants.map((p) => (
              <option key={p.slotId} value={p.slotId}>
                {nameById.get(p.slotId)}
              </option>
            ))}
          </select>
          <select
            value={exclB}
            onChange={(e) => setExclB(e.target.value)}
            aria-label="Second person to exclude"
            className="ss-input text-xs"
          >
            {exchange.participants.map((p) => (
              <option key={p.slotId} value={p.slotId}>
                {nameById.get(p.slotId)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddExclusion}
            className="ss-secondary-button cursor-pointer px-3 text-xs"
          >
            Add
          </button>
        </div>

        {exclusions.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {exclusions.map((rule) => (
              <button
                key={rule.id}
                type="button"
                onClick={() => handleRemoveExclusion(rule.id)}
                className="ss-chip ss-chip-berry cursor-pointer"
                title="Remove exclusion"
              >
                <span>
                  {nameById.get(rule.aId)} ↔ {nameById.get(rule.bId)}
                </span>
                <span>×</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-(--ss-muted-soft)">
            No exclusions yet — anyone can draw anyone else.
          </p>
        )}
      </section>

      <section className="ss-card flex flex-col gap-3 p-5">
        {statusMessage ? (
          <p
            className={`text-xs font-semibold ${
              statusMessage.tone === "error"
                ? "text-(--ss-berry)"
                : "text-(--ss-accent-strong)"
            }`}
            role="status"
          >
            {statusMessage.text}
          </p>
        ) : null}

        <button
          type="button"
          onClick={() => handleSaveOrReshuffle(false)}
          disabled={isBusy}
          className="ss-secondary-button w-full cursor-pointer text-sm"
        >
          {isBusy ? "Saving..." : "Save details & names"}
        </button>

        <button
          type="button"
          onClick={() => handleSaveOrReshuffle(true)}
          disabled={isBusy}
          className="ss-pill-button w-full cursor-pointer"
        >
          {isBusy ? "Working..." : "Shuffle & lock new blind draw"}
        </button>

        <button
          type="button"
          onClick={onDone}
          className="ss-secondary-button w-full cursor-pointer text-sm"
        >
          Back to sibling view →
        </button>
      </section>
    </div>
  );
}
