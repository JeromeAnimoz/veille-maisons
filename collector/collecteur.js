// Collecteur Leboncoin — à exécuter dans un onglet ouvert sur https://www.leboncoin.fr
// (Leboncoin bloque les accès automatiques depuis un serveur : la collecte passe donc par le navigateur).
// Il relève les maisons de la ville choisie dans « Ma recherche », ouvre les annonces nouvelles ou modifiées pour lire
// leur texte, puis envoie le tout à l'adresse /api/ingest du site, qui fait l'analyse.
//
// Pas de pause par minuterie : Chrome ralentit fortement les minuteries des onglets en arrière-plan.
// Les annonces sont lues une par une, ce qui suffit à espacer les requêtes.
//
// Usage : coller la fonction ci-dessous dans la console (ou la faire exécuter par la tâche planifiée),
// puis appeler  await collecter("https://ton-site.vercel.app", "TON_INGEST_TOKEN")
async function collecter(SITE, TOKEN) {
  // La recherche (ville) est réglée sur le site, dans l'onglet « Ma recherche ».
  const SEARCH = (await (await fetch(`${SITE}/api/settings`)).json()).searchUrl;
  const nextData = async (url) => {
    const html = await (await fetch(url, { credentials: "include" })).text();
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    return m ? JSON.parse(m[1]).props.pageProps : null;
  };
  const attrs = (ad) => {
    const o = {};
    for (const a of ad.attributes || []) o[a.key] = a.value_label ?? a.value;
    return o;
  };
  const toNum = (v) => (v == null || v === "" ? null : Number(String(v).replace(/[^\d.]/g, "")) || null);

  // 1. Pages de résultats
  const first = await nextData(SEARCH);
  if (!first?.searchData) throw new Error("Résultats Leboncoin illisibles (page de vérification ?)");
  const pages = first.searchData.max_pages || 1;
  const ads = [...first.searchData.ads];
  for (let p = 2; p <= pages; p++) {
    const d = await nextData(`${SEARCH}&page=${p}`);
    if (d?.searchData) ads.push(...d.searchData.ads);
  }

  // 2. Annonces déjà connues du site
  const auth = { Authorization: `Bearer ${TOKEN}` };
  const known = (await (await fetch(`${SITE}/api/known`, { headers: auth })).json()).known || {};

  // 3. Mise en forme, et lecture du texte des annonces nouvelles ou modifiées
  const seen = new Set();
  const raws = [];
  let details = 0;
  for (const ad of ads) {
    const id = String(ad.list_id);
    if (seen.has(id)) continue;
    seen.add(id);
    const at = attrs(ad);
    const price = Array.isArray(ad.price) ? ad.price[0] : ad.price;
    const raw = {
      id,
      subject: ad.subject,
      price,
      square: toNum(at.square),
      rooms: toNum(at.rooms),
      land: toNum(at.land_plot_surface),
      dpe: at.energy_rate || null,
      owner: ad.owner?.type || null,
      firstPublication: ad.first_publication_date || null,
      indexDate: ad.index_date || null,
      url: ad.url || `https://www.leboncoin.fr/ad/ventes_immobilieres/${id}`,
      lat: ad.location?.lat ?? null,
      lng: ad.location?.lng ?? null,
      locationType: ad.location?.type || null,
      district: ad.location?.district || null,
      city: ad.location?.city || null,
      zipcode: ad.location?.zipcode || null,
      images: (ad.images?.urls || []).slice(0, 8),
    };
    if (known[id] !== `${raw.indexDate ?? ""}|${price}`) {
      try {
        const page = await nextData(`/ad/ventes_immobilieres/${id}`);
        const full = page?.ad;
        if (full) {
          const fa = attrs(full);
          raw.body = full.body || "";
          raw.buildingYear = toNum(fa.building_year);
          raw.condition = fa.global_condition || null;
          raw.oldPrice = toNum(fa.old_price);
          raw.images = (full.images?.urls_large || full.images?.urls || raw.images).slice(0, 8);
          details++;
        }
      } catch (e) {
        console.warn("Annonce illisible", id, e);
      }
    }
    raws.push(raw);
  }

  // 4. Envoi au site
  const res = await fetch(`${SITE}/api/ingest`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    // « complete » permet au site de marquer comme retirées les annonces absentes : seulement si la collecte est entière.
    body: JSON.stringify({ complete: raws.length >= (first.searchData.total || 0) * 0.9, ads: raws }),
  });
  const result = await res.json();
  return { annonces: raws.length, textesLus: details, ...result };
}
