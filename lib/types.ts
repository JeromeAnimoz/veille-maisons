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
  section?: string | null; // facultatif : section cadastrale déjà connue
};

export type Etat = "Récente" | "Ancienne" | "Travaux à prévoir";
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
  section: string | null;
  refM2: number;
  refSource: string;
  inZone: boolean | null;
  works: number | null; // coût estimé des travaux
  totalPrice: number; // prix retenu (avec travaux le cas échéant)
  m2: number; // prix au m² de l'annonce
  totalM2: number; // prix au m² retenu
  gap: number; // écart du prix de l'annonce à la référence
  totalGap: number; // écart retenu (avec travaux)
  verdict: Verdict;
  duplicateOf: string | null;
  firstSeen: string;
  lastSeen: string;
  active: boolean;
  removedAt: string | null;
  hasDetail: boolean;
};

export type Store = {
  updatedAt: string | null;
  ads: Record<string, Ad>;
  sectionCache: Record<string, string | null>;
};
