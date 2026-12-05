import { canEdit } from "@/lib/auth";
import { corsHeaders } from "@/lib/cors";
import { DEFAULT_PREFS, type Prefs } from "@/lib/evaluate";
import { recompute } from "@/lib/analyse";
import { hashCode, publicSettings, readSettings, writeSettings } from "@/lib/settings";
import { readJson, readStore, writeStore } from "@/lib/store";
import type { DvfZone } from "@/lib/types";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}

// Réglages partagés (lus aussi par le collecteur, depuis l'onglet Leboncoin).
export async function GET(req: Request) {
  return Response.json(publicSettings(await readSettings()), { headers: corsHeaders(req.headers.get("origin")) });
}

// Modifie le code ou les critères des notifications du matin.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { code?: string; newCode?: string; notifyPrefs?: Partial<Prefs> };
  const settings = await readSettings();
  const firstCode = !settings.codeHash && typeof body.newCode === "string";
  if (!firstCode && !canEdit(req, settings, body.code))
    return Response.json({ error: settings.codeHash ? "Code incorrect." : "Choisis d'abord un code." }, { status: 403 });

  if (typeof body.newCode === "string") {
    if (body.newCode.trim().length < 4) return Response.json({ error: "Le code doit faire au moins 4 caractères." }, { status: 400 });
    settings.codeHash = hashCode(body.newCode);
  }
  if (body.notifyPrefs) {
    settings.notifyPrefs = { ...DEFAULT_PREFS, ...settings.notifyPrefs, ...body.notifyPrefs };
    const [store, zone] = await Promise.all([readStore(), readJson<DvfZone>("dvf-zone.json")]);
    recompute(store, zone, settings);
    await writeStore(store);
  }
  await writeSettings(settings);
  return Response.json(publicSettings(settings));
}
