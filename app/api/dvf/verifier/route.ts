import { communeSales } from "@/lib/dvf";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Vérification, sur les versions d'essai uniquement : ventes de maisons d'une commune par année, sans rien enregistrer.
export async function GET(req: Request) {
  if (process.env.VERCEL_ENV === "production") return Response.json({ error: "Indisponible sur le site en ligne." }, { status: 404 });
  const url = new URL(req.url);
  const code = url.searchParams.get("commune") ?? "56260";
  const t0 = Date.now();
  const { rows, files, errors, source } = await communeSales(code, { lat: 47.65835, lon: -2.76097 }, 50);
  const parAn: Record<string, number> = {};
  for (const r of rows.filter((r) => r[8] === code)) parAn[r[0].slice(0, 4)] = (parAn[r[0].slice(0, 4)] ?? 0) + 1;
  const dates = rows.map((r) => r[0]).sort();
  return Response.json({ source, sections: files, errors, ventes: rows.length, parAn, du: dates[0], au: dates.at(-1), secondes: (Date.now() - t0) / 1000 });
}
