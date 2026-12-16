import {
  Client,
  isFullDatabase,
  isFullDataSource,
  isFullPage,
  type PageObjectResponse,
  type UpdateDataSourceParameters,
} from "@notionhq/client";
import {
  createInitialExchangeState,
  generateSecretSantaAssignments,
  type ExclusionPair,
  type ProtectionMode,
} from "../draw";
import { hashPin, sealAssignment, unsealAssignment, verifyPin } from "./crypto";

export class SantaConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SantaConfigError";
  }
}

export class SantaActionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "SantaActionError";
    this.status = status;
  }
}

export type PublicParticipant = {
  slotId: string;
  name: string;
  wishlist: string;
  claimed: boolean;
  hasPin: boolean;
};

export type PublicExchange = {
  title: string;
  budget: string;
  exchangeDate: string;
  protectionMode: ProtectionMode;
  exclusions: ExclusionPair[];
  participants: PublicParticipant[];
};

type ExchangeSettingsPayload = {
  title: string;
  budget: string;
  exchangeDate: string;
  protectionMode: ProtectionMode;
  exclusions: ExclusionPair[];
};

type SiblingRecord = {
  pageId: string;
  slotId: string;
  name: string;
  claimed: boolean;
  wishlist: string;
  pinHash: string;
  sealedMatch: string;
};

type LoadedStore = {
  notion: Client;
  databaseId: string;
  dataSourceId: string;
  titlePropertyName: string;
  configPageId: string;
  settings: ExchangeSettingsPayload;
  siblings: SiblingRecord[];
};

const REQUIRED_PROPERTIES = {
  rowType: "Row Type",
  slotId: "Slot ID",
  claimed: "Claimed",
  wishlist: "Wishlist",
  pinHash: "PIN Hash",
  sealedMatch: "Sealed Match",
  settingsJson: "Settings JSON",
} as const;

function readEnv(name: "NOTION_TOKEN" | "NOTION_SECRET_SANTA_DB"): string {
  return (process.env[name] ?? "").trim().replace(/^['"]|['"]$/g, "");
}

function normalizeNotionId(id: string): string {
  const compact = id.replace(/-/g, "");
  if (!/^[a-f0-9]{32}$/i.test(compact)) return id;
  return `${compact.slice(0, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}-${compact.slice(16, 20)}-${compact.slice(20)}`;
}

function createNotionClient(): { notion: Client; databaseId: string } {
  const token = readEnv("NOTION_TOKEN");
  const databaseId = normalizeNotionId(readEnv("NOTION_SECRET_SANTA_DB"));

  if (!token) {
    throw new SantaConfigError("NOTION_TOKEN is not configured.");
  }
  if (!databaseId || databaseId === "...") {
    throw new SantaConfigError("NOTION_SECRET_SANTA_DB is not configured.");
  }

  return { notion: new Client({ auth: token }), databaseId };
}

function richText(content: string) {
  return content ? [{ text: { content: content.slice(0, 1900) } }] : [];
}

function readTitle(page: PageObjectResponse, titleProp: string): string {
  const prop = page.properties[titleProp];
  if (!prop || prop.type !== "title") return "";
  return prop.title.map((t) => t.plain_text).join("").trim();
}

function readRichText(page: PageObjectResponse, name: string): string {
  const prop = page.properties[name];
  if (!prop || prop.type !== "rich_text") return "";
  return prop.rich_text.map((t) => t.plain_text).join("");
}

function readCheckbox(page: PageObjectResponse, name: string): boolean {
  const prop = page.properties[name];
  if (!prop || prop.type !== "checkbox") return false;
  return prop.checkbox;
}

function readSelect(page: PageObjectResponse, name: string): string {
  const prop = page.properties[name];
  if (!prop || prop.type !== "select") return "";
  return prop.select?.name ?? "";
}

function parseSettings(raw: string): ExchangeSettingsPayload {
  const fallback = createInitialExchangeState();
  if (!raw.trim()) {
    return {
      title: fallback.title,
      budget: fallback.budget,
      exchangeDate: fallback.exchangeDate,
      protectionMode: fallback.protectionMode,
      exclusions: [],
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ExchangeSettingsPayload>;
    return {
      title:
        typeof parsed.title === "string" && parsed.title.trim()
          ? parsed.title.trim()
          : fallback.title,
      budget:
        typeof parsed.budget === "string" && parsed.budget.trim()
          ? parsed.budget.trim()
          : fallback.budget,
      exchangeDate:
        typeof parsed.exchangeDate === "string" && parsed.exchangeDate.trim()
          ? parsed.exchangeDate.trim()
          : fallback.exchangeDate,
      protectionMode: parsed.protectionMode === "pin" ? "pin" : "honor",
      exclusions: Array.isArray(parsed.exclusions)
        ? parsed.exclusions.filter(
            (e): e is ExclusionPair =>
              Boolean(e) &&
              typeof e.id === "string" &&
              typeof e.aId === "string" &&
              typeof e.bId === "string",
          )
        : [],
    };
  } catch {
    return {
      title: fallback.title,
      budget: fallback.budget,
      exchangeDate: fallback.exchangeDate,
      protectionMode: fallback.protectionMode,
      exclusions: [],
    };
  }
}

async function resolveAndEnsureSchema(
  notion: Client,
  databaseId: string,
): Promise<{ dataSourceId: string; titlePropertyName: string }> {
  const db = await notion.databases.retrieve({ database_id: databaseId });
  if (!isFullDatabase(db) || db.data_sources.length === 0) {
    throw new SantaConfigError("Notion Secret Santa database has no data source.");
  }

  const dataSourceId = db.data_sources[0].id;
  const ds = await notion.dataSources.retrieve({ data_source_id: dataSourceId });
  if (!isFullDataSource(ds)) {
    throw new SantaConfigError("Unable to inspect Notion data source schema.");
  }

  const existing = ds.properties;
  const titlePropertyName =
    Object.entries(existing).find(([, prop]) => prop.type === "title")?.[0] ??
    "Name";

  const missing: NonNullable<UpdateDataSourceParameters["properties"]> = {};

  if (!existing[REQUIRED_PROPERTIES.rowType]) {
    missing[REQUIRED_PROPERTIES.rowType] = {
      type: "select",
      select: {
        options: [
          { name: "Sibling", color: "green" },
          { name: "Config", color: "yellow" },
        ],
      },
    };
  }
  for (const textProp of [
    REQUIRED_PROPERTIES.slotId,
    REQUIRED_PROPERTIES.wishlist,
    REQUIRED_PROPERTIES.pinHash,
    REQUIRED_PROPERTIES.sealedMatch,
    REQUIRED_PROPERTIES.settingsJson,
  ]) {
    if (!existing[textProp]) {
      missing[textProp] = { type: "rich_text", rich_text: {} };
    }
  }
  if (!existing[REQUIRED_PROPERTIES.claimed]) {
    missing[REQUIRED_PROPERTIES.claimed] = { type: "checkbox", checkbox: {} };
  }

  if (Object.keys(missing).length > 0) {
    await notion.dataSources.update({
      data_source_id: dataSourceId,
      properties: missing,
    });
  }

  return { dataSourceId, titlePropertyName };
}

async function seedExchangeRows(
  notion: Client,
  dataSourceId: string,
  titlePropertyName: string,
): Promise<void> {
  const starter = createInitialExchangeState();
  const assignments = generateSecretSantaAssignments(
    starter.participants.map((p) => p.id),
    [],
  );
  if (!assignments) {
    throw new Error("Failed to generate starter Secret Santa assignments.");
  }

  const settingsPayload: ExchangeSettingsPayload = {
    title: starter.title,
    budget: starter.budget,
    exchangeDate: starter.exchangeDate,
    protectionMode: starter.protectionMode,
    exclusions: [],
  };

  await notion.pages.create({
    parent: { type: "data_source_id", data_source_id: dataSourceId },
    properties: {
      [titlePropertyName]: {
        title: [{ text: { content: "Exchange Settings" } }],
      },
      [REQUIRED_PROPERTIES.rowType]: { select: { name: "Config" } },
      [REQUIRED_PROPERTIES.slotId]: { rich_text: richText("config") },
      [REQUIRED_PROPERTIES.settingsJson]: {
        rich_text: richText(JSON.stringify(settingsPayload)),
      },
    },
  });

  for (const person of starter.participants) {
    const recipientSlotId = assignments[person.id];
    await notion.pages.create({
      parent: { type: "data_source_id", data_source_id: dataSourceId },
      properties: {
        [titlePropertyName]: {
          title: [{ text: { content: person.name } }],
        },
        [REQUIRED_PROPERTIES.rowType]: { select: { name: "Sibling" } },
        [REQUIRED_PROPERTIES.slotId]: { rich_text: richText(person.id) },
        [REQUIRED_PROPERTIES.claimed]: { checkbox: false },
        [REQUIRED_PROPERTIES.wishlist]: { rich_text: richText(person.wishlist) },
        [REQUIRED_PROPERTIES.pinHash]: { rich_text: [] },
        [REQUIRED_PROPERTIES.sealedMatch]: {
          rich_text: richText(sealAssignment(person.id, recipientSlotId)),
        },
      },
    });
  }
}

async function loadStore(): Promise<LoadedStore> {
  const { notion, databaseId } = createNotionClient();
  const { dataSourceId, titlePropertyName } = await resolveAndEnsureSchema(
    notion,
    databaseId,
  );

  let query = await notion.dataSources.query({
    data_source_id: dataSourceId,
    page_size: 50,
  });

  let pages = query.results.filter((item): item is PageObjectResponse =>
    isFullPage(item),
  );

  const hasStructuredRows = pages.some((page) => {
    const rowType = readSelect(page, REQUIRED_PROPERTIES.rowType);
    return rowType === "Config" || rowType === "Sibling";
  });

  if (!hasStructuredRows) {
    // Archive blank starter rows created by Notion's empty database template.
    for (const blankPage of pages) {
      const title = readTitle(blankPage, titlePropertyName);
      if (!title) {
        await notion.pages.update({ page_id: blankPage.id, in_trash: true });
      }
    }
    await seedExchangeRows(notion, dataSourceId, titlePropertyName);
    query = await notion.dataSources.query({
      data_source_id: dataSourceId,
      page_size: 50,
    });
    pages = query.results.filter((item): item is PageObjectResponse =>
      isFullPage(item),
    );
  }

  const configPage = pages.find(
    (p) => readSelect(p, REQUIRED_PROPERTIES.rowType) === "Config",
  );
  if (!configPage) {
    throw new SantaConfigError("Config row is missing from the Secret Santa database.");
  }

  const siblings: SiblingRecord[] = pages
    .filter((p) => readSelect(p, REQUIRED_PROPERTIES.rowType) === "Sibling")
    .map((p) => ({
      pageId: p.id,
      slotId: readRichText(p, REQUIRED_PROPERTIES.slotId).trim(),
      name: readTitle(p, titlePropertyName) || "Unnamed",
      claimed: readCheckbox(p, REQUIRED_PROPERTIES.claimed),
      wishlist: readRichText(p, REQUIRED_PROPERTIES.wishlist),
      pinHash: readRichText(p, REQUIRED_PROPERTIES.pinHash).trim(),
      sealedMatch: readRichText(p, REQUIRED_PROPERTIES.sealedMatch).trim(),
    }))
    .filter((s) => s.slotId.length > 0)
    .sort((a, b) => a.slotId.localeCompare(b.slotId, undefined, { numeric: true }));

  const settings = parseSettings(
    readRichText(configPage, REQUIRED_PROPERTIES.settingsJson),
  );

  return {
    notion,
    databaseId,
    dataSourceId,
    titlePropertyName,
    configPageId: configPage.id,
    settings,
    siblings,
  };
}

function toPublicExchange(store: LoadedStore): PublicExchange {
  return {
    title: store.settings.title,
    budget: store.settings.budget,
    exchangeDate: store.settings.exchangeDate,
    protectionMode: store.settings.protectionMode,
    exclusions: store.settings.exclusions,
    participants: store.siblings.map((s) => ({
      slotId: s.slotId,
      name: s.name,
      wishlist: s.wishlist,
      claimed: s.claimed,
      hasPin: s.pinHash.length > 0,
    })),
  };
}

export async function getPublicExchange(): Promise<PublicExchange> {
  const store = await loadStore();
  return toPublicExchange(store);
}

export async function claimOrRevealPerson(params: {
  slotId: string;
  pin?: string;
  wishlistDraft?: string;
}): Promise<{
  exchange: PublicExchange;
  recipient: { slotId: string; name: string; wishlist: string };
}> {
  const store = await loadStore();
  const giver = store.siblings.find((s) => s.slotId === params.slotId);
  if (!giver) {
    throw new SantaActionError("Sibling not found.", 404);
  }

  let nextPinHash = giver.pinHash;

  if (store.settings.protectionMode === "pin") {
    const pin = (params.pin ?? "").trim();
    if (!/^\d{4}$/.test(pin)) {
      throw new SantaActionError("Enter a 4-digit PIN.", 400);
    }
    if (giver.pinHash) {
      if (!verifyPin(giver.slotId, pin, giver.pinHash)) {
        throw new SantaActionError("Wrong PIN for this person.", 403);
      }
    } else {
      nextPinHash = hashPin(giver.slotId, pin);
    }
  }

  const recipientSlotId = unsealAssignment(giver.slotId, giver.sealedMatch);
  if (!recipientSlotId) {
    throw new SantaActionError(
      "This draw entry could not be unsealed. Try reshuffling in Host setup.",
      500,
    );
  }

  const recipient = store.siblings.find((s) => s.slotId === recipientSlotId);
  if (!recipient) {
    throw new SantaActionError("Matched recipient was not found.", 500);
  }

  const shouldSaveDraft = !giver.claimed && params.wishlistDraft !== undefined;
  const nextWishlist = shouldSaveDraft
    ? params.wishlistDraft!.trim().slice(0, 500)
    : giver.wishlist;

  const needsUpdate =
    !giver.claimed || nextPinHash !== giver.pinHash || shouldSaveDraft;

  if (needsUpdate) {
    await store.notion.pages.update({
      page_id: giver.pageId,
      properties: {
        [REQUIRED_PROPERTIES.claimed]: { checkbox: true },
        ...(nextPinHash !== giver.pinHash
          ? { [REQUIRED_PROPERTIES.pinHash]: { rich_text: richText(nextPinHash) } }
          : {}),
        ...(shouldSaveDraft
          ? { [REQUIRED_PROPERTIES.wishlist]: { rich_text: richText(nextWishlist) } }
          : {}),
      },
    });
    giver.claimed = true;
    giver.pinHash = nextPinHash;
    giver.wishlist = nextWishlist;
  }

  return {
    exchange: toPublicExchange(store),
    recipient: {
      slotId: recipient.slotId,
      name: recipient.name,
      wishlist: recipient.wishlist,
    },
  };
}

export async function updateSiblingWishlist(params: {
  slotId: string;
  pin?: string;
  wishlist: string;
}): Promise<PublicExchange> {
  const store = await loadStore();
  const sibling = store.siblings.find((s) => s.slotId === params.slotId);
  if (!sibling) {
    throw new SantaActionError("Sibling not found.", 404);
  }

  if (store.settings.protectionMode === "pin") {
    const pin = (params.pin ?? "").trim();
    if (!sibling.pinHash || !verifyPin(sibling.slotId, pin, sibling.pinHash)) {
      throw new SantaActionError("Enter your valid 4-digit PIN first.", 403);
    }
  }

  const cleaned = params.wishlist.trim().slice(0, 500);
  await store.notion.pages.update({
    page_id: sibling.pageId,
    properties: {
      [REQUIRED_PROPERTIES.wishlist]: { rich_text: richText(cleaned) },
    },
  });
  sibling.wishlist = cleaned;

  return toPublicExchange(store);
}

export async function updateHostSettings(params: {
  title: string;
  budget: string;
  exchangeDate: string;
  protectionMode: ProtectionMode;
  exclusions: ExclusionPair[];
  names: Array<{ slotId: string; name: string }>;
  forceReshuffle?: boolean;
}): Promise<{ exchange: PublicExchange; didReshuffle: boolean }> {
  const store = await loadStore();

  const validSlotIds = new Set(store.siblings.map((s) => s.slotId));
  const cleanExclusions = params.exclusions.filter(
    (e) =>
      e.aId !== e.bId && validSlotIds.has(e.aId) && validSlotIds.has(e.bId),
  );

  // Verify exclusions allow a valid draw before mutating anything.
  const newAssignments = generateSecretSantaAssignments(
    store.siblings.map((s) => s.slotId),
    cleanExclusions,
  );
  if (!newAssignments) {
    throw new SantaActionError(
      "Too many exclusions — no valid Secret Santa draw exists.",
      400,
    );
  }

  const exclusionsChanged =
    JSON.stringify(
      [...store.settings.exclusions]
        .map((e) => [e.aId, e.bId].sort().join("-"))
        .sort(),
    ) !==
    JSON.stringify(
      [...cleanExclusions]
        .map((e) => [e.aId, e.bId].sort().join("-"))
        .sort(),
    );

  const shouldReshuffle = Boolean(params.forceReshuffle) || exclusionsChanged;

  const nextSettings: ExchangeSettingsPayload = {
    title: params.title.trim().slice(0, 80) || "Siblings Secret Santa",
    budget: params.budget.trim().slice(0, 40) || "$35 limit",
    exchangeDate: params.exchangeDate.trim().slice(0, 40) || "Dec 25",
    protectionMode: params.protectionMode === "pin" ? "pin" : "honor",
    exclusions: cleanExclusions,
  };

  await store.notion.pages.update({
    page_id: store.configPageId,
    properties: {
      [REQUIRED_PROPERTIES.settingsJson]: {
        rich_text: richText(JSON.stringify(nextSettings)),
      },
    },
  });
  store.settings = nextSettings;

  const nameMap = new Map(
    params.names.map((n) => [n.slotId, n.name.trim().slice(0, 40)]),
  );

  for (const sibling of store.siblings) {
    const nextName = nameMap.get(sibling.slotId) || sibling.name;
    const nameChanged = nextName !== sibling.name;

    if (shouldReshuffle || nameChanged) {
      const sealed = shouldReshuffle
        ? sealAssignment(sibling.slotId, newAssignments[sibling.slotId])
        : sibling.sealedMatch;

      await store.notion.pages.update({
        page_id: sibling.pageId,
        properties: {
          ...(nameChanged
            ? {
                [store.titlePropertyName]: {
                  title: [{ text: { content: nextName } }],
                },
              }
            : {}),
          ...(shouldReshuffle
            ? {
                [REQUIRED_PROPERTIES.claimed]: { checkbox: false },
                [REQUIRED_PROPERTIES.pinHash]: { rich_text: [] },
                [REQUIRED_PROPERTIES.sealedMatch]: { rich_text: richText(sealed) },
              }
            : {}),
        },
      });

      sibling.name = nextName;
      if (shouldReshuffle) {
        sibling.claimed = false;
        sibling.pinHash = "";
        sibling.sealedMatch = sealed;
      }
    }
  }

  return {
    exchange: toPublicExchange(store),
    didReshuffle: shouldReshuffle,
  };
}

export async function resetSiblingPinBlindly(slotId: string): Promise<PublicExchange> {
  const store = await loadStore();
  const sibling = store.siblings.find((s) => s.slotId === slotId);
  if (!sibling) {
    throw new SantaActionError("Sibling not found.", 404);
  }

  await store.notion.pages.update({
    page_id: sibling.pageId,
    properties: {
      [REQUIRED_PROPERTIES.pinHash]: { rich_text: [] },
    },
  });
  sibling.pinHash = "";

  return toPublicExchange(store);
}
