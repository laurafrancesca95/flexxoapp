import { describe, expect, it } from "vitest";
import type { Montageproject } from "../src/core/data/exports";
import { STANDAARD_FASEN, nieuweInzet, type TeamWeek } from "../src/modules/montageplanning/model";
import { maakPublicatie, weekInhoud } from "../src/modules/montageplanning/publicatie";
import { kanInvullen, nieuweRegel } from "../src/modules/monteur/uren";
import { indienControle, maandagVanWeek, metStap, nieuwBriefje, opSlot, overzicht } from "../src/modules/monteur/weekbriefje";

const project = (x: Partial<Montageproject> = {}): Montageproject => ({
  projectnummer: "PRJ-0001", omschrijving: "Dak", soort: "Nieuwbouw", klant: "Testklant", land: "FR", plaats: "Testville",
  status: "In productie", gewensteStart: new Date(2026, 10, 30), vcUrenWerk: 90, vcUrenReis: 24, ...x,
});
const W = "2026-W49";
const MA = "2026-11-30";
const team: TeamWeek = { id: `${W}|1`, week: W, nummer: 1, leden: ["7", "8"], bouwleider: "7", voertuig: "Bus 1" };
const inzet = nieuweInzet(project(), 1, MA, 3, STANDAARD_FASEN); // aanreis ma + 3 werkdagen di-do, hotel ma-do
const pub = maakPublicatie(W, MA, weekInhoud(MA, [inzet], [team], [], W), undefined, "t");
const vr = new Date(2026, 11, 4, 17, 0); // vrijdag
const r = (datum: string, van: string, tot: string, soort: "werk" | "reis" = "werk") => nieuweRegel({ personeelsnummer: "7", datum, projectnummer: "PRJ-0001", soort, van, tot });

describe("weekurenbriefje", () => {
  it("vindt de maandag bij een weeksleutel", () => {
    expect(maandagVanWeek("2026-W49")).toBe(MA);
    expect(maandagVanWeek("2027-W01")).toBe("2027-01-04");
  });

  it("neemt team, bouwleider en hotelnachten over uit de planning", () => {
    const b = nieuwBriefje(pub, "7", W, MA);
    expect(b).toMatchObject({ team: 1, bouwleider: true, status: "concept", startpunt: "Hotel bij project" });
    expect(b.dagen.filter((d) => d.hotel).map((d) => d.datum)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
  });

  it("toont geplande dagen zonder uren als ontbrekend en blokkeert indienen", () => {
    const b = nieuwBriefje(pub, "7", W, MA);
    const regels = [r(MA, "06:00", "14:00", "reis"), r("2026-12-01", "07:00", "17:00"), r("2026-12-02", "07:00", "17:00")];
    const o = overzicht(b, regels, pub, vr);
    expect(o.filter((d) => d.ontbreekt).map((d) => d.datum)).toEqual(["2026-12-03"]);
    expect(o[0]).toMatchObject({ werk: 0, reis: 480 });
    expect(indienControle(b, regels, pub, vr).fout).toHaveLength(1);
    // Met een opmerking op die dag mag het wel.
    const metOpm = { ...b, dagen: b.dagen.map((d) => (d.datum === "2026-12-03" ? { ...d, opmerking: "Ziek" } : d)) };
    expect(indienControle(metOpm, regels, pub, vr).fout).toEqual([]);
  });

  it("blokkeert bij een lopende klok en waarschuwt bij extra werk", () => {
    const b = { ...nieuwBriefje(pub, "7", W, MA), dagen: nieuwBriefje(pub, "7", W, MA).dagen.map((d) => ({ ...d, opmerking: "x" })) };
    const loopt = [r("2026-12-04", "07:00", "")];
    expect(indienControle(b, loopt, pub, vr).fout).toContain("Er loopt nog een klok. Stop die eerst.");
    const extra = [{ ...r("2026-12-04", "07:00", "09:00"), extra: true }];
    expect(indienControle(b, extra, pub, vr).waarschuwing[0]).toMatch(/buiten de planning/);
  });

  it("na indienen op slot, ook voor aanvullen via het briefje; teruggestuurd weer open", () => {
    const b = metStap(nieuwBriefje(pub, "7", W, MA), "ingediend", "A", undefined, vr);
    expect(opSlot(b)).toBe(true);
    expect(kanInvullen(MA, vr, opSlot(b), true)).toBe(false);
    const terug = metStap(b, "teruggestuurd", "Admin", "Reistijd ontbreekt", vr);
    expect(opSlot(terug)).toBe(false);
    expect(terug.historie.map((h) => h.status)).toEqual(["ingediend", "teruggestuurd"]);
    // Een week later via het briefje nog aanvullen.
    expect(kanInvullen(MA, new Date(2026, 11, 8, 9), false, true)).toBe(true);
    expect(kanInvullen(MA, new Date(2026, 11, 8, 9), false, false)).toBe(false);
  });
});
