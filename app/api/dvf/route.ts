import { readJson } from "@/lib/store";
import type { DvfZone } from "@/lib/types";

export const dynamic = "force-dynamic";

// Ventes DVF de maisons dans le rayon de la recherche.
export async function GET() {
  const zone = await readJson<DvfZone>("dvf-zone.json");
  if (!zone) return Response.json({ error: "Ventes DVF pas encore téléchargées." }, { status: 404 });
  return Response.json(zone, { headers: { "Cache-Control": "private, max-age=300" } });
}
