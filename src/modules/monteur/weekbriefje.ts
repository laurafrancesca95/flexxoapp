// Weekurenbriefje: aan het eind van de week gevormd uit de geklokte en ingevulde uren van de monteur.
// De uren zelf staan als Uurregels (één bron); het briefje voegt per dag hotel, privé-km en een opmerking
// toe, en houdt de status bij: concept → ingediend → goedgekeurd of teruggestuurd → verwerkt (Bemet).
import { dagVan, isWeekend, maandagVan, plusDagen, weekDagen, type Dag } from "../montageplanning/model";
import { weekVanMonteur, type Publicatie } from "../montageplanning/publicatie";
import { hotelOp, verblijfVan } from "../montageplanning/reis";
import { duurMin, fouten, loopt, type Uurregel } from "./uren";

export const STARTPUNT = ["Huis", "Hotel bij project"] as const;
export type BriefjeStatus = "concept" | "ingediend" | "teruggestuurd" | "goedgekeurd" | "verwerkt";

export interface BriefjeDag {
  datum: Dag;
  /** Overnachting in een hotel van deze dag op de volgende. */
  hotel: boolean;
  priveKm: number;
  opmerking: string;
}

export interface Stap {
  status: BriefjeStatus;
  op: string;
  door: string;
  opmerking?: string;
}

export interface Weekbriefje {
  id: string; // `${week}|${personeelsnummer}`
  week: string;
  maandag: Dag;
  personeelsnummer: string;
  team?: number;
  bouwleider?: boolean;
  startpunt: (typeof STARTPUNT)[number];
  dagen: BriefjeDag[];
  status: BriefjeStatus;
  /** Wat er met het briefje is gebeurd, nieuwste laatst (indienen, goedkeuren, terugsturen …). */
  historie: Stap[];
  /** Versie van de publicatie waaruit hotel en team zijn overgenomen. */
  bronVersie?: number;
}

export const briefjeId = (week: string, pnr: string) => `${week}|${pnr}`;

/** Maandag van een weeksleutel als "2026-W48". */
export function maandagVanWeek(w: string): Dag | null {
  const m = /^(\d{4})-W(\d{2})$/.exec(w);
  if (!m) return null;
  const jan4 = dagVan(new Date(Number(m[1]), 0, 4));
  return plusDagen(maandagVan(jan4), (Number(m[2]) - 1) * 7);
}

/** Nieuw briefje: hotelnachten en team uit de gepubliceerde planning. */
export function nieuwBriefje(pub: Publicatie | undefined, pnr: string, week: string, maandag: Dag): Weekbriefje {
  const mijn = weekVanMonteur(pub, pnr);
  const dagen = weekDagen(maandag).map((datum) => ({
    datum,
    hotel: (mijn?.inzet ?? []).some((i) => verblijfVan(i) === "Hotel" && !!hotelOp(i, datum, pnr)),
    priveKm: 0,
    opmerking: "",
  }));
  return {
    id: briefjeId(week, pnr), week, maandag, personeelsnummer: pnr, team: mijn?.team?.nummer, bouwleider: mijn?.team?.bouwleider === pnr,
    startpunt: dagen[0]?.hotel ? "Hotel bij project" : "Huis", dagen, status: "concept", historie: [], bronVersie: pub?.versie,
  };
}

/** Ingediend, goedgekeurd of verwerkt: de monteur kan niets meer aanpassen. */
export const opSlot = (b?: Pick<Weekbriefje, "status">) => !!b && (b.status === "ingediend" || b.status === "goedgekeurd" || b.status === "verwerkt");

export interface DagOverzicht {
  datum: Dag;
  gepland: string[]; // projectnummers
  regels: Uurregel[];
  werk: number; // minuten
  reis: number;
  /** Gepland, al voorbij of vandaag, en nog geen uren of opmerking. */
  ontbreekt: boolean;
}

export function overzicht(b: Weekbriefje, regels: Uurregel[], pub: Publicatie | undefined, nu = new Date()): DagOverzicht[] {
  const mijn = weekVanMonteur(pub, b.personeelsnummer);
  const vd = dagVan(nu);
  return weekDagen(b.maandag).map((datum) => {
    const r = regels.filter((x) => x.personeelsnummer === b.personeelsnummer && x.datum === datum).sort((x, y) => x.van.localeCompare(y.van));
    const gepland = (mijn?.afwezig ? [] : mijn?.inzet ?? []).filter((i) => i.dagen.some((d) => d.datum === datum)).map((i) => i.projectnummer);
    const opm = b.dagen.find((d) => d.datum === datum)?.opmerking.trim();
    return {
      datum, gepland, regels: r,
      werk: r.filter((x) => x.soort === "werk").reduce((s, x) => s + duurMin(x, nu), 0),
      reis: r.filter((x) => x.soort === "reis").reduce((s, x) => s + duurMin(x, nu), 0),
      ontbreekt: gepland.length > 0 && datum <= vd && !r.length && !opm,
    };
  });
}

/**
 * Controle voor het indienen. Fouten blokkeren (lopende klok, ongeldige tijden, week nog niet voorbij
 * en niet alles ingevuld); waarschuwingen mag de monteur bewust negeren.
 */
export function indienControle(b: Weekbriefje, regels: Uurregel[], pub: Publicatie | undefined, nu = new Date()) {
  const dagen = overzicht(b, regels, pub, nu);
  const alle = dagen.flatMap((d) => d.regels);
  const fout: string[] = [];
  const waarschuwing: string[] = [];
  if (alle.some(loopt)) fout.push("Er loopt nog een klok. Stop die eerst.");
  const ongeldig = alle.filter((r) => !loopt(r) && fouten(r, regels).length);
  if (ongeldig.length) fout.push(ongeldig.length === 1 ? "Eén regel klopt niet (tijden of overlap)." : `${ongeldig.length} regels kloppen niet (tijden of overlap).`);
  if (!alle.length && !b.dagen.some((d) => d.opmerking.trim())) fout.push("Er staan nog geen uren op dit briefje.");
  const missend = dagen.filter((d) => d.ontbreekt);
  if (missend.length) fout.push(`Op ${missend.length === 1 ? "1 geplande dag" : `${missend.length} geplande dagen`} staan nog geen uren. Vul ze aan of zet bij die dag een opmerking (bijv. ziek of vrij).`);
  const toekomst = dagen.filter((d) => d.datum > dagVan(nu) && d.gepland.length && !isWeekend(d.datum));
  if (toekomst.length) waarschuwing.push("De week is nog niet voorbij. Dagen die nog komen tellen niet mee.");
  const lang = dagen.filter((d) => d.werk + d.reis > 14 * 60);
  if (lang.length) waarschuwing.push(`Meer dan 14 uur op ${lang.length === 1 ? "1 dag" : `${lang.length} dagen`}. Klopt dat?`);
  const extra = alle.filter((r) => r.extra).length;
  if (extra) waarschuwing.push(`${extra === 1 ? "1 regel" : `${extra} regels`} buiten de planning. De administratie controleert die apart.`);
  return { fout, waarschuwing };
}

export function totalen(dagen: DagOverzicht[]) {
  return { werk: dagen.reduce((s, d) => s + d.werk, 0), reis: dagen.reduce((s, d) => s + d.reis, 0) };
}

export function metStap(b: Weekbriefje, status: BriefjeStatus, door: string, opmerking?: string, nu = new Date()): Weekbriefje {
  return { ...b, status, historie: [...b.historie, { status, op: nu.toISOString(), door, ...(opmerking ? { opmerking } : {}) }] };
}

export const STATUS_LABEL: Record<BriefjeStatus, string> = {
  concept: "Concept", ingediend: "Ingediend", teruggestuurd: "Teruggestuurd", goedgekeurd: "Goedgekeurd", verwerkt: "Verwerkt",
};
export const STATUS_TONE = { concept: "neutral", ingediend: "info", teruggestuurd: "warning", goedgekeurd: "success", verwerkt: "success" } as const;
