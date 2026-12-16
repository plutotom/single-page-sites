import { SecretSantaMockup } from "./SecretSantaMockup";
import {
  getPublicExchange,
  SantaConfigError,
  type PublicExchange,
} from "./lib/notion-santa";

export const dynamic = "force-dynamic";

export default async function SecretSantaPage() {
  let initialNotionExchange: PublicExchange | null = null;

  try {
    initialNotionExchange = await getPublicExchange();
  } catch (error) {
    if (!(error instanceof SantaConfigError)) {
      console.error("Secret Santa Notion load failed; falling back to mockup", error);
    }
  }

  return <SecretSantaMockup initialNotionExchange={initialNotionExchange} />;
}
