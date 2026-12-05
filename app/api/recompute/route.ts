import { recompute } from "@/lib/analyse";
import { canEdit } from "@/lib/auth";
import { readSettings } from "@/lib/settings";
import { readJson, readStore, writeStore } from "@/lib/store";
import type { DvfZone } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Réapplique les règles d'analyse (état du bien, références, verdicts) aux annonces déjà relevées,
// sans attendre la collecte du matin. Utile après un changement de règle.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { code?: string };
  const settings = await readSettings();
  if (!canEdit(req, settings, body.code)) return Response.json({ error: "Code incorrect." }, { status: 403 });
  const store = await readStore();
  const zone = await readJson<DvfZone>("dvf-zone.json");
  recompute(store, zone, settings);
  await writeStore(store);
  const active = Object.values(store.ads).filter((a) => a.active);
  const etats: Record<string, number> = {};
  for (const a of active) etats[a.etat] = (etats[a.etat] ?? 0) + 1;
  return Response.json({ ok: true, active: active.length, etats, deals: active.filter((a) => a.verdict === "Bonne affaire").length });
}
