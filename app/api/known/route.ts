import { authorized, corsHeaders } from "@/lib/cors";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}

// Liste des annonces déjà lues en détail, pour que le collecteur n'ouvre que les nouvelles ou les modifiées.
export async function GET(req: Request) {
  const headers = corsHeaders(req.headers.get("origin"));
  if (!authorized(req)) return Response.json({ error: "Jeton invalide" }, { status: 401, headers });
  const store = await readStore();
  const known: Record<string, string> = {};
  for (const ad of Object.values(store.ads)) if (ad.hasDetail) known[ad.id] = `${ad.indexDate ?? ""}|${ad.price}`;
  return Response.json({ known }, { headers });
}
