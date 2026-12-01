import { describe, expect, it } from "vitest";
import type { Medewerker, Montageproject } from "../src/core/data/exports";
import { STANDAARD_FASEN, nieuweInzet, type TeamWeek } from "../src/modules/montageplanning/model";
import { maakPublicatie, weekInhoud } from "../src/modules/montageplanning/publicatie";
import { leegRapport } from "../src/modules/monteur/bouwdagrapport";
import { nieuweRegel } from "../src/modules/monteur/uren";
import { metStap, nieuwBriefje } from "../src/modules/monteur/weekbriefje";
import { aantalAfwijkingen, bemetUrenRegels, controleer } from "../src/modules/administratie/controle";

const project: Montageproject = {
  projectnummer: "PRJ-0001", omschrijving: "Dak", soort: "Nieuwbouw", klant: "Testklant", land: "FR", plaats: "Testville",
  status: "In productie", gewensteStart: new Date(2026, 10, 30), vcUrenWerk: 90, vcUrenReis: 24,
};
const projecten = new Map([[project.projectnummer, project]]);
const W = "2026-W49";
const MA = "2026-11-30";
const team: TeamWeek = { id: `${W}|1`, week: W, nummer: 1, leden: ["7", "8"], bouwleider: "7", voertuig: "Bus 1" };
const inzet = nieuweInzet(project, 1, MA, 3, STANDAARD_FASEN);
const pub = maakPublicatie(W, MA, weekInhoud(MA, [inzet], [team], [], W), undefined, "t");
const nu = new Date(2026, 11, 7, 9, 0); // maandag erna
const r = (datum: string, van: string, tot: string, soort: "werk" | "reis" = "werk", x = {}) =>
  nieuweRegel({ personeelsnummer: "7", datum, projectnummer: "PRJ-0001", soort, van, tot, ...x });

/** Uren precies volgens de planning. */
function volgensPlanning() {
  const dagen = controleer(nieuwBriefje(pub, "7", W, MA), [], pub, [], projecten, nu);
  const regels = dagen.flatMap((d) => d.gepland.flatMap((g) => {
    if (g.soort === "reis") return [r(d.datum, "06:00", "12:00", "reis")];
    const uit = [r(d.datum, "07:00", g.soort === "werk-reis" ? "15:00" : "17:00")];
    if (g.soort === "werk-reis") uit.push(r(d.datum, "15:00", "20:00", "reis"));
    if (g.soort === "reis-werk") uit.unshift(r(d.datum, "05:30", "07:00", "reis"));
    return uit;
  }));
  return { dagen, regels };
}

describe("controle urenbriefje", () => {
  it("geeft geen afwijkingen als alles volgens de planning is geboekt", () => {
    const { regels } = volgensPlanning();
    const b = nieuwBriefje(pub, "7", W, MA);
    const dagen = controleer(b, regels, pub, [], projecten, nu);
    expect(dagen.flatMap((d) => d.afwijkingen.filter((a) => a.ernst === "let op"))).toEqual([]);
    expect(dagen[0].gepland[0]).toMatchObject({ projectnummer: "PRJ-0001", verblijf: "Hotel" });
    // Zonder bouwdagrapport alleen een info-melding.
    expect(dagen.some((d) => d.afwijkingen.some((a) => a.soort === "rapport" && a.ernst === "info"))).toBe(true);
  });

  it("meldt een geplande dag zonder uren, extra werk en een hotel dat niet klopt", () => {
    const { regels } = volgensPlanning();
    const di = "2026-12-01";
    const zonderDi = regels.filter((x) => x.datum !== di);
    const extra = r("2026-12-02", "17:00", "18:00", "werk", { projectnummer: "WERKPLAATS", extra: true });
    const b = nieuwBriefje(pub, "7", W, MA);
    const fout = { ...b, dagen: b.dagen.map((d) => (d.datum === "2026-12-02" ? { ...d, hotel: !d.hotel } : d)) };
    const dagen = controleer(fout, [...zonderDi, extra], pub, [], projecten, nu);
    const soorten = (d: string) => dagen.find((x) => x.datum === d)!.afwijkingen.filter((a) => a.ernst === "let op").map((a) => a.soort);
    expect(soorten(di)).toContain("leeg");
    expect(soorten("2026-12-02")).toEqual(expect.arrayContaining(["extra", "hotel"]));
    expect(dagen.find((x) => x.datum === "2026-12-02")!.afwijkingen.find((a) => a.soort === "extra")!.tekst).toMatch(/1:00 u op de werkplaats/);
    expect(aantalAfwijkingen(dagen)).toBeGreaterThanOrEqual(3);
  });

  it("vergelijkt werkuren met het getekende bouwdagrapport (marge 15 minuten)", () => {
    const { regels } = volgensPlanning();
    const di = "2026-12-01";
    const rapport = (tot: string) => leegRapport("PRJ-0001", di, {
      uren: [{ personeelsnummer: "7", naam: "A", van: "07:00", tot, werk: (Number(tot.slice(0, 2)) - 7) * 60 + Number(tot.slice(3)), reis: 0 }],
      monteur: { personeelsnummer: "7", naam: "A", beeld: "x", getekendOp: `${di}T17:00:00` },
      klant: { naam: "K", beeld: "x", getekendOp: `${di}T17:00:00` },
    });
    const b = nieuwBriefje(pub, "7", W, MA);
    const af = (rap: ReturnType<typeof rapport>) => controleer(b, regels, pub, [rap], projecten, nu).find((d) => d.datum === di)!.afwijkingen.filter((a) => a.soort === "rapport");
    expect(af(rapport("17:10"))).toEqual([]);
    expect(af(rapport("16:00"))[0].tekst).toMatch(/10:00 u op het briefje, 9:00 u in het rapport/);
  });
});

describe("uren naar Bemet", () => {
  it("maakt één regel per tijdblok, met hotel en privé-km op de eerste regel van de dag", () => {
    const b0 = nieuwBriefje(pub, "7", W, MA);
    const b = metStap({ ...b0, dagen: b0.dagen.map((d) => (d.datum === MA ? { ...d, hotel: true, priveKm: 34, opmerking: "Vroeg weg" } : d)) }, "goedgekeurd", "Admin");
    const regels = [r(MA, "12:00", "17:00"), r(MA, "06:00", "12:00", "reis", { vervoer: "Vlucht", omschrijving: "Aanreis" }), r(MA, "18:00", "", "werk"), nieuweRegel({ personeelsnummer: "8", datum: MA, projectnummer: "X", soort: "werk", van: "07:00", tot: "08:00" })];
    const mensen = new Map([["7", { personeelsnummer: "7", voornaam: "Test", achternaam: "Monteur" } as Medewerker]]);
    const uit = bemetUrenRegels([b], regels, mensen);
    expect(uit).toHaveLength(2); // lopende klok en andere monteur niet mee
    expect(uit[0]).toMatchObject({ naam: "Test Monteur", soort: "Reis", van: "06:00", uren: 6, vervoer: "Vlucht", chauffeur: "Nee", hotel: "Ja", priveKm: 34, opmerking: "Vroeg weg · Aanreis" });
    expect(uit[1]).toMatchObject({ soort: "Werk", uren: 5, vervoer: "", chauffeur: "", hotel: "Nee", priveKm: null });
  });
});
