// Reis en verblijf van een team bij één inzet. De planning boekt de reis (bus, vlucht, boot …) en
// eventueel een hotel; de administratie controleert hiermee later de ingediende urenbriefjes.
import type { Montageproject } from "../../core/data/exports";
import { AANREIS, THUISREIS, plusDagen, type Dag, type Inzet, type InzetDag } from "./model";

export const VERVOER = ["Bus", "Auto", "Vlucht", "Trein", "Boot", "Anders"] as const;
export type Vervoer = (typeof VERVOER)[number];
export const REISSOORT = ["Heenreis", "Terugreis", "Tussendoor"] as const;
export type Reissoort = (typeof REISSOORT)[number];
/** Thuis = elke dag heen en weer vanaf huis; Hotel = overnachten bij het project. */
export const VERBLIJF = ["Thuis", "Hotel"] as const;
export type Verblijf = (typeof VERBLIJF)[number];

/** Verwijzing naar een geüploade boekingsbevestiging (de inhoud staat apart opgeslagen). */
export interface BijlageRef {
  id: string;
  naam: string;
  type: string;
  grootte: number;
}

export interface Reis {
  id: string;
  soort: Reissoort;
  datum: Dag;
  vervoer: Vervoer;
  /** "06:40", leeg = nog niet bekend. */
  vertrek: string;
  aankomst: string;
  /** Bijv. "Werkplaats → Rennes" of "AMS → NTE". */
  route: string;
  /** Vluchtnummer, boekingsnummer, kenteken, … */
  details: string;
  /** Leeg = het hele team. */
  monteurs: string[];
  geboekt: boolean;
  bijlagen: BijlageRef[];
}

export interface Hotel {
  id: string;
  naam: string;
  adres: string;
  /** Eerste nacht. */
  vanaf: Dag;
  /** Vertrekdag (de nacht ervoor is de laatste). */
  tot: Dag;
  monteurs: string[];
  geboekt: boolean;
  bijlagen: BijlageRef[];
}

/** Landen waar het team normaal met de eigen bus heen rijdt. */
const BUSLANDEN = ["NL", "DE", "BE", "LU"];
export const vervoerVoorstel = (p?: Pick<Montageproject, "land">): Vervoer => (p && !BUSLANDEN.includes(p.land) ? "Vlucht" : "Bus");
export const verblijfVoorstel = (p?: Pick<Montageproject, "land">): Verblijf => (p && p.land !== "NL" ? "Hotel" : "Thuis");

/** Eigen bus of auto hoeft niet geboekt te worden. */
export const eigenVervoer = (v: Vervoer) => v === "Bus" || v === "Auto";
export const reisRond = (r: Reis) => r.geboekt || eigenVervoer(r.vervoer);

let teller = 0;
const nieuwId = (x: string) => `${x}${Date.now().toString(36)}${(teller++).toString(36)}`;

export const nieuweReis = (x: Partial<Reis> & Pick<Reis, "soort" | "datum" | "vervoer">): Reis => ({
  id: nieuwId("r"), vertrek: "", aankomst: "", route: "", details: "", monteurs: [], geboekt: false, bijlagen: [], ...x,
});
export const nieuwHotel = (x: Partial<Hotel> & Pick<Hotel, "vanaf" | "tot">): Hotel => ({
  id: nieuwId("h"), naam: "", adres: "", monteurs: [], geboekt: false, bijlagen: [], ...x,
});

/** Aaneengesloten blokken dagen: een gat (weekend thuis) begint een nieuw blok. */
export function reisBlokken(dagen: InzetDag[]): Dag[][] {
  const out: Dag[][] = [];
  for (const d of dagen) {
    const blok = out[out.length - 1];
    if (blok && plusDagen(blok[blok.length - 1], 1) === d.datum) blok.push(d.datum);
    else out.push([d.datum]);
  }
  return out;
}

/**
 * Heen- en terugreis en hotel als startpunt voor de planner. Met de eigen bus en zonder weekendwerk gaat
 * het team in het weekend naar huis: per week een heenreis, hotel en terugreis. Bij vliegen doorlopend hotel.
 */
export function standaardReis(p: Pick<Montageproject, "land" | "plaats"> | undefined, dagen: InzetDag[], verblijf: Verblijf, opts: { vervoer?: Vervoer } = {}): Pick<Inzet, "verblijf" | "reizen" | "hotels"> {
  if (!dagen.length || verblijf === "Thuis") return { verblijf, reizen: [], hotels: [] };
  const vervoer = opts.vervoer ?? vervoerVoorstel(p);
  const plaats = p?.plaats || "project";
  const reizen: Reis[] = [];
  const hotels: Hotel[] = [];
  // Met eigen bus in het weekend naar huis; bij vliegen (of trein, boot) doorlopend in het hotel.
  const blokken = eigenVervoer(vervoer) ? reisBlokken(dagen) : [dagen.map((d) => d.datum)];
  for (const blok of blokken) {
    const [eerste, laatste] = [blok[0], blok[blok.length - 1]];
    reizen.push(nieuweReis({ soort: "Heenreis", datum: eerste, vervoer, route: `Werkplaats → ${plaats}` }));
    reizen.push(nieuweReis({ soort: "Terugreis", datum: laatste, vervoer, route: `${plaats} → werkplaats` }));
    if (laatste > eerste) hotels.push(nieuwHotel({ vanaf: eerste, tot: laatste, adres: plaats }));
  }
  return { verblijf, reizen, hotels };
}

const dagVerschil = (a: Dag, b: Dag) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

/**
 * Past reis en hotel aan als de dagen van een inzet veranderen (verslepen, dag erbij of eraf).
 * Nog niet met de hand aangepast: opnieuw opbouwen. Wel aangepast: heenreis blijft op de eerste dag,
 * terugreis en vertrek uit het hotel op de laatste dag, de rest schuift mee.
 */
export function pasReisAan(oud: Pick<Inzet, "dagen" | "reizen" | "hotels" | "verblijf" | "reisAangepast">, dagen: InzetDag[]): Pick<Inzet, "reizen" | "hotels"> {
  if (!oud.dagen.length || !dagen.length) return { reizen: oud.reizen, hotels: oud.hotels };
  if (!oud.reisAangepast && oud.verblijf) {
    const plaats = oud.hotels?.[0]?.adres || oud.reizen?.[0]?.route.split("→ ")[1] || "";
    const n = standaardReis({ land: "", plaats }, dagen, oud.verblijf, { vervoer: oud.reizen?.[0]?.vervoer ?? "Bus" });
    return { reizen: n.reizen, hotels: n.hotels };
  }
  const [o0, o1] = [oud.dagen[0].datum, oud.dagen[oud.dagen.length - 1].datum];
  const [n0, n1] = [dagen[0].datum, dagen[dagen.length - 1].datum];
  const delta = dagVerschil(o0, n0);
  const schuif = (d: Dag) => (d === o0 ? n0 : d === o1 ? n1 : plusDagen(d, delta));
  return {
    reizen: oud.reizen?.map((r) => ({ ...r, datum: r.soort === "Heenreis" && r.datum === o0 ? n0 : r.soort === "Terugreis" && r.datum === o1 ? n1 : schuif(r.datum) })),
    hotels: oud.hotels?.map((h) => ({ ...h, vanaf: schuif(h.vanaf), tot: h.tot === o1 ? n1 : schuif(h.tot) })),
  };
}

// ---- Lezen ------------------------------------------------------------------------------
export const reizenOp = (i: Pick<Inzet, "reizen">, d: Dag) => (i.reizen ?? []).filter((r) => r.datum === d);

/** Nachten van een hotelboeking (de vertrekdag zelf niet). */
export function nachten(h: Pick<Hotel, "vanaf" | "tot">): Dag[] {
  const out: Dag[] = [];
  for (let d = h.vanaf; d < h.tot && out.length < 60; d = plusDagen(d, 1)) out.push(d);
  return out;
}

const voorMij = (lijst: string[], pnr?: string) => !pnr || !lijst.length || lijst.includes(pnr);

/** Hotelboeking voor de nacht van dag d (optioneel voor één monteur). */
export const hotelOp = (i: Pick<Inzet, "hotels">, d: Dag, pnr?: string) =>
  (i.hotels ?? []).find((h) => voorMij(h.monteurs, pnr) && nachten(h).includes(d));

export const reizenVoor = (i: Pick<Inzet, "reizen">, pnr?: string) => (i.reizen ?? []).filter((r) => voorMij(r.monteurs, pnr));

/**
 * Soort dag voor de kleur op het bord: alleen reizen, reis gevolgd door werk, werk gevolgd door reis, of alleen werk.
 * Bij verblijf thuis is het dagelijkse heen en weer gewoon onderdeel van de werkdag.
 */
export type DagSoort = "reis" | "reis-werk" | "werk-reis" | "werk";
export function dagSoort(i: Pick<Inzet, "verblijf" | "reizen">, dag: InzetDag): DagSoort {
  if (dag.fase === AANREIS || new RegExp(`^${THUISREIS}$`, "i").test(dag.fase)) return "reis";
  if (i.verblijf === "Thuis") return "werk";
  const r = reizenOp(i, dag.datum);
  if (r.some((x) => x.soort === "Heenreis")) return "reis-werk";
  if (r.length || new RegExp(`${THUISREIS}$`, "i").test(dag.fase)) return "werk-reis";
  return "werk";
}

/** Wat de planner nog moet regelen voor deze inzet. */
export function reisOpen(i: Pick<Inzet, "verblijf" | "reizen" | "hotels">): string[] {
  if (i.verblijf !== "Hotel") return [];
  const out: string[] = [];
  const reizen = i.reizen ?? [];
  if (!reizen.some((r) => r.soort === "Heenreis")) out.push("Heenreis vastleggen");
  if (!reizen.some((r) => r.soort === "Terugreis")) out.push("Terugreis vastleggen");
  const nietGeboekt = reizen.filter((r) => !reisRond(r)).length;
  if (nietGeboekt) out.push(nietGeboekt === 1 ? "1 reis nog boeken" : `${nietGeboekt} reizen nog boeken`);
  if (!(i.hotels ?? []).length) out.push("Hotel vastleggen");
  else if ((i.hotels ?? []).some((h) => !h.geboekt)) out.push("Hotel nog boeken");
  return out;
}

/** Verblijf van een inzet; bij oude planningen zonder keuze het voorstel op land. */
export const verblijfVan = (i: Pick<Inzet, "verblijf">, p?: Pick<Montageproject, "land">): Verblijf => i.verblijf ?? verblijfVoorstel(p);
