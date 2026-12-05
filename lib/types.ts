// Annonce telle que le collecteur la relève sur Leboncoin (dans le Chrome de l'utilisateur).
export type RawAd = {
  id: string;
  subject: string;
  body?: string; // texte complet, présent seulement quand le collecteur a ouvert l'annonce
  price: number;
  square: number;
  rooms?: number | null;
  land?: number | null;
  dpe?: string | null;
  owner?: string | null; // "pro" | "private"
  firstPublication?: string | null;
  indexDate?: string | null;
  url: string;
  lat?: number | null;
  lng?: number | null;
  locationType?: string | null; // "city" | "district" | "street" | "streetNumber"
  district?: string | null;
  city?: string | null;
  zipcode?: string | null;
  buildingYear?: number | null;
  condition?: string | null; // état général indiqué par Leboncoin
  oldPrice?: number | null;
  images?: string[];
};

// « Travaux supposés » : l'annonce ne dit ni que la maison est récente, ni qu'elle est sans travaux.
export type Etat = "Récente" | "Sans travaux" | "Travaux à prévoir" | "Travaux supposés";
export type Kind = "Revente" | "Constructeur" | "Viager" | "Recherche" | "Vendu occupé";
export type Verdict =
  | "Bonne affaire"
  | "Sous le marché"
  | "Prix de marché"
  | "Au-dessus du marché"
  | "Non comparable"
  | "Doublon";

export type Ad = RawAd & {
  kind: Kind;
  etat: Etat;
  mention: string | null;
  refM2: number | null; // médiane DVF des maisons comparables autour du bien
  refN: number; // nombre de ventes derrière cette médiane
  refSource: string; // ex. « 14 ventes à moins de 1 km »
  inZone: boolean | null; // dans le rayon de la recherche (null : localisation inconnue)
  distanceKm: number | null; // distance au centre de la recherche
  duplicateOf: string | null;
  searchId: string; // recherche (ville) pendant laquelle l'annonce a été relevée
  firstSeen: string;
  lastSeen: string;
  active: boolean;
  removedAt: string | null;
  removedReason: "Retirée de Leboncoin" | "Ancienne recherche" | null;
  priceHistory: { date: string; price: number }[];
  hasDetail: boolean;
  // Évaluation avec les réglages par défaut (sert aux notifications du matin).
  works: number | null;
  totalPrice: number;
  m2: number;
  totalM2: number;
  gap: number | null;
  totalGap: number | null;
  verdict: Verdict;
};

export type Store = {
  updatedAt: string | null;
  ads: Record<string, Ad>;
};

/** Vente DVF compacte : [date, prix, surface, pièces, terrain, lat, lon, adresse, code commune]. */
export type Sale = [string, number, number, number | null, number | null, number, number, string, string];

export type DvfZone = {
  searchId: string;
  generatedAt: string;
  latestDate: string | null;
  center: { lat: number; lon: number };
  radiusKm: number;
  communes: Record<string, string>;
  rows: Sale[];
};

export type City = { code: string; nom: string; codesPostaux: string[]; departement: string };

export type Settings = {
  searchId: string;
  city: City;
  center: { lat: number; lon: number; source: "mairie" | "centre de la commune" };
  radiusKm: number;
  codeHash: string | null; // code de modification (haché)
  updatedAt: string;
  notifyPrefs: import("./evaluate").Prefs; // critères utilisés pour les notifications du matin
  pending: { searchId: string; city: City; center: Settings["center"]; communes: Record<string, string>; startedAt: string } | null;
  history: { searchId: string; city: string; from: string; to: string }[];
};
