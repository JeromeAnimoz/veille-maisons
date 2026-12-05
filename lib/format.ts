const nb = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

export const euros = (v: number | null | undefined) => (v == null ? "—" : `${nb.format(v)} €`);
export const m2price = (v: number | null | undefined) => (v == null ? "—" : `${nb.format(Math.round(v))} €/m²`);
export const num = (v: number | null | undefined) => (v == null ? "—" : nb.format(v));
export const pct = (v: number | null | undefined) => {
  if (v == null || !isFinite(v)) return "—";
  const p = Math.round(v * 100);
  return `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)} %`;
};

const dateFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const shortDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });
export const longDate = (iso: string | null | undefined) => (iso ? dateFmt.format(new Date(iso)) : "—");
export const dateCourte = (iso: string | null | undefined) => (iso ? shortDate.format(new Date(iso)) : "—");

export function depuis(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const days = Math.floor((now - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "aujourd’hui";
  if (days === 1) return "hier";
  if (days < 30) return `il y a ${days} jours`;
  const months = Math.floor(days / 30);
  return months === 1 ? "il y a 1 mois" : `il y a ${months} mois`;
}

export const updatedLabel = (iso: string | null) => {
  if (!iso) return "jamais mis à jour";
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(d);
  const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(d);
  return `Mis à jour le ${day} à ${time.replace(":", " h ")}`;
};

/** Distance en mètres entre deux points GPS. */
export function distance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function median(values: number[]): number | null {
  const v = values.filter((x) => isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}
