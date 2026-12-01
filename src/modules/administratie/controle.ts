// Controle van een ingediend weekurenbriefje door de administratie: per dag de gepubliceerde planning
// (werk, reis, hotel of thuis) naast de geboekte uren en het bouwdagrapport, met automatische afwijkingen.
// Plus de regels voor de uren-import in Bemet. Zonder React, zodat alles te testen is.
import type { Medewerker, Montageproject } from "../../core/data/exports";
import { dagVan, naarDate, type Dag } from "../montageplanning/model";
import { weekVanMonteur, type Publicatie } from "../montageplanning/publicatie";
import { dagSoort, hotelOp, reizenVoor, verblijfVan, type DagSoort, type Reis, type Verblijf } from "../montageplanning/reis";
import { rapportId, rapportStatus, type Bouwdagrapport, type RapportStatus, type RapportUren } from "../monteur/bouwdagrapport";
import { duurMin, type Uurregel } from "../monteur/uren";
import { overzicht, type Weekbriefje } from "../monteur/weekbriefje";

export interface Afwijking {
  soort: "leeg" | "extra" | "hotel" | "reis" | "rapport" | "lang";
  ernst: "let op" | "info";
  tekst: string;
}

export interface GeplandItem {
  projectnummer: string;
  fase: string;
  soort: DagSoort;
  verblijf: Verblijf;
  reizen: Reis[];
}

export interface RapportVoorDag {
  projectnummer: string;
  status: RapportStatus;
  rapport?: Bouwdagrapport;
  /** Uren van deze monteur volgens het rapport. */
  uren?: RapportUren;
}

export interface ControleDag {
  datum: Dag;
  gepland: GeplandItem[];
  geplandHotel: boolean;
  regels: Uurregel[];
  werk: number;
  reis: number;
  hotel: boolean;
  priveKm: number;
  opmerking: string;
  rapporten: RapportVoorDag[];
  afwijkingen: Afwijking[];
}

const uurTekst = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const MARGE = 15; // minuten verschil met het bouwdagrapport dat nog goed is

export function controleer(b: Weekbriefje, regels: Uurregel[], pub: Publicatie | undefined, rapporten: Bouwdagrapport[], projecten: Map<string, Montageproject>, nu = new Date()): ControleDag[] {
  const pnr = b.personeelsnummer;
  const mijn = weekVanMonteur(pub, pnr);
  const dagen = overzicht(b, regels, pub, nu);
  return dagen.map((d) => {
    const info = b.dagen.find((x) => x.datum === d.datum);
    const inzet = (mijn?.afwezig ? [] : mijn?.inzet ?? []).filter((i) => i.dagen.some((x) => x.datum === d.datum));
    const gepland: GeplandItem[] = inzet.map((i) => {
      const verblijf = verblijfVan(i, projecten.get(i.projectnummer));
      const dag = i.dagen.find((x) => x.datum === d.datum)!;
      return { projectnummer: i.projectnummer, fase: dag.fase, soort: dagSoort({ ...i, verblijf }, dag), verblijf, reizen: reizenVoor(i, pnr).filter((r) => r.datum === d.datum) };
    });
    const geplandHotel = inzet.some((i) => verblijfVan(i, projecten.get(i.projectnummer)) === "Hotel" && !!hotelOp(i, d.datum, pnr));
    const rapp: RapportVoorDag[] = gepland.map((g) => {
      const r = rapporten.find((x) => x.id === rapportId(g.projectnummer, d.datum));
      return { projectnummer: g.projectnummer, status: rapportStatus(r), rapport: r, uren: r?.uren?.find((u) => u.personeelsnummer === pnr) };
    });

    const af: Afwijking[] = [];
    const plannedNrs = new Set(gepland.map((g) => g.projectnummer));
    if (d.ontbreekt || (gepland.length && !d.regels.length && d.datum <= dagVan(nu))) {
      af.push({ soort: "leeg", ernst: "let op", tekst: info?.opmerking ? `Geen uren op een geplande dag. Opmerking: "${info.opmerking}"` : "Geen uren op een geplande dag." });
    }
    for (const nr of new Set(d.regels.filter((r) => r.extra || !plannedNrs.has(r.projectnummer)).map((r) => r.projectnummer))) {
      const min = d.regels.filter((r) => r.projectnummer === nr).reduce((s, r) => s + duurMin(r, nu), 0);
      af.push({ soort: "extra", ernst: "let op", tekst: `${uurTekst(min)} u op ${nr === "WERKPLAATS" ? "de werkplaats" : nr}, niet gepland op deze dag.` });
    }
    if (!!info?.hotel !== geplandHotel) {
      af.push({ soort: "hotel", ernst: "let op", tekst: info?.hotel ? "Hotelovernachting op het briefje, maar niet in de planning." : "Hotel gepland, maar op het briefje geen overnachting." });
    }
    const metHotel = gepland.some((g) => g.verblijf === "Hotel");
    const geplandeReis = gepland.flatMap((g) => g.reizen);
    const reisDag = gepland.some((g) => g.soort !== "werk");
    if (metHotel && d.reis > 0 && !reisDag && !geplandeReis.length) af.push({ soort: "reis", ernst: "let op", tekst: `${uurTekst(d.reis)} u reis op een dag zonder geplande reis.` });
    if (geplandeReis.length && d.reis === 0) {
      const r = geplandeReis[0];
      af.push({ soort: "reis", ernst: "let op", tekst: `${r.soort} gepland (${r.vervoer.toLowerCase()}${r.vertrek ? ` ${r.vertrek}` : ""}), maar geen reisuren geboekt.` });
    }
    for (const r of rapp) {
      if (r.status === "getekend" && r.uren) {
        const eigen = d.regels.filter((x) => x.projectnummer === r.projectnummer && x.soort === "werk").reduce((s, x) => s + duurMin(x, nu), 0);
        if (Math.abs(eigen - r.uren.werk) > MARGE) af.push({ soort: "rapport", ernst: "let op", tekst: `Werkuren op ${r.projectnummer} wijken af van het bouwdagrapport: ${uurTekst(eigen)} u op het briefje, ${uurTekst(r.uren.werk)} u in het rapport.` });
      } else if (d.datum <= dagVan(nu) && d.regels.some((x) => x.projectnummer === r.projectnummer)) {
        af.push({ soort: "rapport", ernst: "info", tekst: r.status === "leeg" ? `Geen bouwdagrapport voor ${r.projectnummer}.` : `Bouwdagrapport ${r.projectnummer} is nog niet door de klant getekend.` });
      }
    }
    if (d.werk + d.reis > 12 * 60) af.push({ soort: "lang", ernst: "info", tekst: `Lange dag: ${uurTekst(d.werk + d.reis)} u.` });

    return {
      datum: d.datum, gepland, geplandHotel, regels: d.regels, werk: d.werk, reis: d.reis,
      hotel: !!info?.hotel, priveKm: info?.priveKm ?? 0, opmerking: info?.opmerking ?? "", rapporten: rapp, afwijkingen: af,
    };
  });
}

export const aantalAfwijkingen = (dagen: ControleDag[]) => dagen.reduce((s, d) => s + d.afwijkingen.filter((a) => a.ernst === "let op").length, 0);

// ---- Import in Bemet ----------------------------------------------------------------------
export const BEMET_UREN_KOPPEN = [
  "Personeelsnummer", "Naam", "Week", "Datum", "Projectnummer", "Soort", "Van", "Tot", "Uren", "Buiten planning", "Vervoer", "Chauffeur", "Hotelovernachting", "Privé-km", "Opmerking",
];

export interface BemetUurregel {
  personeelsnummer: string;
  naam: string;
  week: string;
  datum: Date;
  projectnummer: string;
  soort: "Werk" | "Reis";
  van: string;
  tot: string;
  uren: number;
  extra: "Ja" | "Nee";
  vervoer: string;
  chauffeur: "Ja" | "Nee" | "";
  hotel: "Ja" | "Nee";
  priveKm: number | null;
  opmerking: string;
}

/** Eén regel per tijdblok; hotel, privé-km en dagopmerking staan op de eerste regel van de dag. */
export function bemetUrenRegels(briefjes: Weekbriefje[], regels: Uurregel[], mensen: Map<string, Medewerker>): BemetUurregel[] {
  const out: BemetUurregel[] = [];
  for (const b of briefjes) {
    const m = mensen.get(b.personeelsnummer);
    const naam = m ? `${m.voornaam} ${m.achternaam}` : b.personeelsnummer;
    for (const dag of b.dagen) {
      const r = regels.filter((x) => x.personeelsnummer === b.personeelsnummer && x.datum === dag.datum && x.tot).sort((x, y) => x.van.localeCompare(y.van));
      r.forEach((x, k) => out.push({
        personeelsnummer: b.personeelsnummer, naam, week: b.week, datum: naarDate(x.datum), projectnummer: x.projectnummer,
        soort: x.soort === "werk" ? "Werk" : "Reis", van: x.van, tot: x.tot, uren: Math.round((duurMin(x) / 60) * 100) / 100,
        extra: x.extra ? "Ja" : "Nee", vervoer: x.soort === "reis" ? x.vervoer ?? "" : "", chauffeur: x.soort === "reis" ? (x.chauffeur ? "Ja" : "Nee") : "",
        hotel: k === 0 && dag.hotel ? "Ja" : "Nee", priveKm: k === 0 && dag.priveKm ? dag.priveKm : null,
        opmerking: [k === 0 ? dag.opmerking : "", x.omschrijving].filter(Boolean).join(" · "),
      }));
    }
  }
  return out;
}
