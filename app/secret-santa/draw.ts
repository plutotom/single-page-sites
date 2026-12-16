export type ProtectionMode = "pin" | "honor";

export type Participant = {
  id: string;
  name: string;
  wishlist: string;
  pin: string | null;
  claimed: boolean;
};

export type ExclusionPair = {
  id: string;
  aId: string;
  bId: string;
};

export type ExchangeState = {
  title: string;
  budget: string;
  exchangeDate: string;
  protectionMode: ProtectionMode;
  participants: Participant[];
  exclusions: ExclusionPair[];
  assignments: Record<string, string>;
  hasRandomized: boolean;
};

const INITIAL_PARTICIPANTS: Participant[] = [
  {
    id: "p1",
    name: "Isaiah",
    wishlist: "Specialty coffee beans, wool socks, or a good hardcover book.",
    pin: null,
    claimed: false,
  },
  {
    id: "p2",
    name: "Chloe",
    wishlist: "Matcha whisk set, cozy crewneck (M), or dark chocolate.",
    pin: null,
    claimed: false,
  },
  {
    id: "p3",
    name: "Michael",
    wishlist: "Pour-over filters, board game expansion, or warm beanie.",
    pin: null,
    claimed: false,
  },
  {
    id: "p4",
    name: "Sibling 4",
    wishlist: "",
    pin: null,
    claimed: false,
  },
  {
    id: "p5",
    name: "Sibling 5",
    wishlist: "",
    pin: null,
    claimed: false,
  },
  {
    id: "p6",
    name: "Sibling 6",
    wishlist: "",
    pin: null,
    claimed: false,
  },
  {
    id: "p7",
    name: "Sibling 7",
    wishlist: "",
    pin: null,
    claimed: false,
  },
  {
    id: "p8",
    name: "Sibling 8",
    wishlist: "",
    pin: null,
    claimed: false,
  },
];

/** Deterministic starter map so SSR and first client paint match; randomized on first draw or reshuffle. */
const STARTER_ASSIGNMENTS: Record<string, string> = {
  p1: "p4",
  p2: "p7",
  p3: "p1",
  p4: "p6",
  p5: "p2",
  p6: "p8",
  p7: "p3",
  p8: "p5",
};

export function createInitialExchangeState(): ExchangeState {
  return {
    title: "Siblings Secret Santa",
    budget: "$35 limit",
    exchangeDate: "Dec 25",
    protectionMode: "honor",
    participants: INITIAL_PARTICIPANTS.map((p) => ({ ...p })),
    exclusions: [],
    assignments: { ...STARTER_ASSIGNMENTS },
    hasRandomized: false,
  };
}

function shuffledCopy<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generates a valid blind Secret Santa assignment (nobody draws themselves,
 * and symmetric exclusion pairs are never matched). Returns null if the
 * exclusion rules leave no valid assignment.
 */
export function generateSecretSantaAssignments(
  participantIds: string[],
  exclusions: ExclusionPair[],
): Record<string, string> | null {
  if (participantIds.length < 2) return null;

  const blocked = new Map<string, Set<string>>();
  for (const id of participantIds) {
    blocked.set(id, new Set([id]));
  }
  for (const pair of exclusions) {
    blocked.get(pair.aId)?.add(pair.bId);
    blocked.get(pair.bId)?.add(pair.aId);
  }

  const orderedGivers = [...participantIds].sort((a, b) => {
    const aAllowed = participantIds.length - (blocked.get(a)?.size ?? 1);
    const bAllowed = participantIds.length - (blocked.get(b)?.size ?? 1);
    return aAllowed - bAllowed;
  });

  const usedReceivers = new Set<string>();
  const result: Record<string, string> = {};

  function backtrack(index: number): boolean {
    if (index === orderedGivers.length) return true;
    const giverId = orderedGivers[index];
    const giverBlocked = blocked.get(giverId) ?? new Set<string>();

    const candidates = shuffledCopy(
      participantIds.filter(
        (candidateId) =>
          !usedReceivers.has(candidateId) && !giverBlocked.has(candidateId),
      ),
    );

    for (const receiverId of candidates) {
      usedReceivers.add(receiverId);
      result[giverId] = receiverId;
      if (backtrack(index + 1)) {
        return true;
      }
      delete result[giverId];
      usedReceivers.delete(receiverId);
    }

    return false;
  }

  return backtrack(0) ? result : null;
}
