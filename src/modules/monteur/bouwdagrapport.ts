// Bouwdagrapport: per project per dag de gewerkte uren van het team, de uitgevoerde werkzaamheden en
// bijzonderheden, afgetekend door de bouwleider en de klant. Zonder React, zodat alles te testen is.
import type { Dag } from "../montageplanning/model";
import { duurMin, minuten, type Uurregel } from "./uren";

export interface Handtekening {
  naam: string;
  /** PNG als data-URL. */
  beeld: string;
  getekendOp: string;
}

export interface RapportUren {
  personeelsnummer: string;
  naam: string;
  van: string; // eerste begintijd
  tot: string; // laatste eindtijd
  werk: number; // minuten
  reis: number;
}

export interface Bouwdagrapport {
  id: string; // `${projectnummer}|${datum}`
  projectnummer: string;
  datum: Dag;
  team?: number;
  werkzaamheden: string;
  bijzonderheden: string;
  /** Werk dat niet in de opdracht stond (voor de nacalculatie). */
  meerwerk: string;
  /** Vastgelegd bij het tekenen; daarvoor live uit de klokregistratie. */
  uren?: RapportUren[];
  monteur?: Handtekening & { personeelsnummer: string };
  klant?: Handtekening;
  gewijzigd: string;
}

export const rapportId = (projectnummer: string, datum: Dag) => `${projectnummer}|${datum}`;

export const leegRapport = (projectnummer: string, datum: Dag, x: Partial<Bouwdagrapport> = {}): Bouwdagrapport => ({
  id: rapportId(projectnummer, datum), projectnummer, datum, werkzaamheden: "", bijzonderheden: "", meerwerk: "", gewijzigd: new Date().toISOString(), ...x,
});

/** Uren van de teamleden op dit project op deze dag, uit hun klokregistratie. */
export function urenVoorRapport(regels: Uurregel[], leden: { personeelsnummer: string; naam: string }[], projectnummer: string, datum: Dag, nu = new Date()): RapportUren[] {
  return leden.map(({ personeelsnummer, naam }) => {
    const r = regels.filter((x) => x.personeelsnummer === personeelsnummer && x.datum === datum && x.projectnummer === projectnummer);
    const begin = r.map((x) => x.van).filter((t) => minuten(t) != null).sort();
    const eind = r.map((x) => x.tot).filter((t) => minuten(t) != null).sort();
    return {
      personeelsnummer, naam,
      van: begin[0] ?? "",
      tot: r.some((x) => !x.tot) ? "" : eind[eind.length - 1] ?? "",
      werk: r.filter((x) => x.soort === "werk").reduce((s, x) => s + duurMin(x, nu), 0),
      reis: r.filter((x) => x.soort === "reis").reduce((s, x) => s + duurMin(x, nu), 0),
    };
  });
}

export type RapportStatus = "leeg" | "concept" | "wacht op klant" | "getekend";

export function rapportStatus(r?: Bouwdagrapport): RapportStatus {
  if (!r) return "leeg";
  if (r.monteur && r.klant) return "getekend";
  if (r.monteur) return "wacht op klant";
  return "concept";
}

/** Wat ontbreekt er nog voordat de bouwleider kan tekenen. */
export function ontbreekt(r: Bouwdagrapport, uren: RapportUren[]): string[] {
  const out: string[] = [];
  if (!r.werkzaamheden.trim()) out.push("Beschrijf de uitgevoerde werkzaamheden.");
  if (!uren.some((u) => u.werk + u.reis > 0)) out.push("Er zijn nog geen uren geklokt op dit project.");
  if (uren.some((u) => u.van && !u.tot)) out.push("Er loopt nog een klok. Stop die eerst.");
  return out;
}

/** Na de handtekening van de klant ligt het rapport vast. */
export const vergrendeld = (r?: Bouwdagrapport) => rapportStatus(r) === "getekend";
