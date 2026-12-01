// Uren van de monteur: live klokken op de orders van vandaag, achteraf aanvullen binnen dezelfde week,
// extra werk buiten de planning, en opmerkingen met tijdstempel op elke order. Zonder React, zodat alles te testen is.
import { dagVan, maandagVan, type Dag } from "../montageplanning/model";
import type { Vervoer } from "../montageplanning/reis";

export type UurSoort = "werk" | "reis";

export interface Uurregel {
  id: string;
  personeelsnummer: string;
  datum: Dag;
  projectnummer: string; // of WERKPLAATS
  soort: UurSoort;
  van: string; // "07:02"
  /** Leeg = de klok loopt nog. */
  tot: string;
  /** Live geklokt of achteraf ingevuld. */
  bron: "klok" | "handmatig";
  /** Werk of reis dat niet in de planning stond. */
  extra?: boolean;
  omschrijving: string;
  vervoer?: Vervoer;
  /** Bij reis: chauffeur geweest. */
  chauffeur?: boolean;
  gemaakt: string;
  gewijzigd: string;
}

export interface Opmerking {
  id: string;
  personeelsnummer: string;
  naam: string;
  projectnummer: string;
  /** De dag waar de opmerking over gaat. */
  datum: Dag;
  tekst: string;
  /** Tijdstempel waarop de opmerking is gemaakt. */
  gemaakt: string;
}

export const WERKPLAATS = "WERKPLAATS";

// ---- Tijd -------------------------------------------------------------------------------
export const minuten = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const tijdVan = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
export const loopt = (r: Pick<Uurregel, "tot">) => !r.tot;

/** Duur in minuten. Een lopende klok telt tot nu (alleen op de dag zelf). */
export function duurMin(r: Pick<Uurregel, "van" | "tot" | "datum">, nu = new Date()): number {
  const a = minuten(r.van);
  if (a == null) return 0;
  const z = r.tot ? minuten(r.tot) : r.datum === dagVan(nu) ? nu.getHours() * 60 + nu.getMinutes() : null;
  if (z == null) return 0;
  return Math.max(0, z - a);
}

export const urenTekst = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, "0")} u`;

export function totaal(regels: Uurregel[], nu = new Date()) {
  const werk = regels.filter((r) => r.soort === "werk").reduce((s, r) => s + duurMin(r, nu), 0);
  const reis = regels.filter((r) => r.soort === "reis").reduce((s, r) => s + duurMin(r, nu), 0);
  return { werk, reis, totaal: werk + reis };
}

// ---- Wat mag wanneer --------------------------------------------------------------------
/** Live klokken kan alleen op vandaag. */
export const kanKlokken = (datum: Dag, nu = new Date()) => datum === dagVan(nu);

/**
 * Uren invullen of aanpassen: vandaag en eerdere dagen van dezelfde week. Via het weekurenbriefje ook
 * dagen uit een eerdere week, zolang dat briefje niet is ingediend. Toekomstige dagen nooit.
 */
export function kanInvullen(datum: Dag, nu = new Date(), weekOpSlot = false, viaBriefje = false) {
  const vd = dagVan(nu);
  if (weekOpSlot || datum > vd) return false;
  return viaBriefje || maandagVan(datum) === maandagVan(vd);
}

/** Opmerkingen kunnen altijd, ook op toekomstige of afgelopen orders. */
export const kanOpmerken = () => true;

// ---- Klokken ----------------------------------------------------------------------------
let teller = 0;
export const nieuwId = (x = "u") => `${x}${Date.now().toString(36)}${(teller++).toString(36)}`;

export function nieuweRegel(x: Partial<Uurregel> & Pick<Uurregel, "personeelsnummer" | "datum" | "projectnummer" | "soort">, nu = new Date()): Uurregel {
  const t = nu.toISOString();
  return { id: nieuwId(), van: "", tot: "", bron: "handmatig", omschrijving: "", gemaakt: t, gewijzigd: t, ...x };
}

/**
 * Start de klok op een order. Een klok die nog loopt (bij welke order dan ook) wordt eerst gestopt,
 * zodat er nooit twee tegelijk lopen. Geeft de te bewaren regels terug.
 */
export function startKlok(
  regels: Uurregel[], x: Pick<Uurregel, "personeelsnummer" | "projectnummer" | "soort"> & Partial<Pick<Uurregel, "omschrijving" | "vervoer" | "extra">>, nu = new Date(),
): Uurregel[] {
  const datum = dagVan(nu);
  const van = tijdVan(nu);
  const gestopt = regels.filter((r) => r.personeelsnummer === x.personeelsnummer && loopt(r)).map((r) => stopKlok(r, nu));
  return [...gestopt, nieuweRegel({ ...x, datum, van, bron: "klok" }, nu)];
}

/** Stopt een lopende klok. Liep hij nog van een eerdere dag, dan stopt hij om 23:59 van die dag. */
export function stopKlok(r: Uurregel, nu = new Date()): Uurregel {
  const tot = r.datum === dagVan(nu) ? tijdVan(nu) : "23:59";
  return { ...r, tot: (minuten(tot) ?? 0) <= (minuten(r.van) ?? 0) ? r.van : tot, gewijzigd: nu.toISOString() };
}

export const lopendeKlok = (regels: Uurregel[], pnr: string) => regels.find((r) => r.personeelsnummer === pnr && loopt(r));

// ---- Controles --------------------------------------------------------------------------
export function fouten(r: Uurregel, alle: Uurregel[]): string[] {
  const out: string[] = [];
  const a = minuten(r.van);
  const z = minuten(r.tot);
  if (a == null) out.push("Vul een begintijd in.");
  if (r.tot && z == null) out.push("Eindtijd is ongeldig.");
  if (a != null && z != null && z <= a) out.push("Eindtijd moet na de begintijd liggen.");
  if (!r.projectnummer) out.push("Kies een order of de werkplaats.");
  if (a != null) {
    const eind = z ?? a;
    const botst = alle.some((o) => {
      if (o.id === r.id || o.personeelsnummer !== r.personeelsnummer || o.datum !== r.datum) return false;
      const oa = minuten(o.van);
      const oz = minuten(o.tot) ?? (loopt(o) ? 24 * 60 : null);
      return oa != null && oz != null && a < oz && Math.max(eind, a + 1) > oa;
    });
    if (botst) out.push("Overlapt met andere uren op deze dag.");
  }
  return out;
}
