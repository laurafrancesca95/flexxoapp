import { describe, expect, it } from "vitest";
import { leegRapport, ontbreekt, rapportStatus, urenVoorRapport, vergrendeld } from "../src/modules/monteur/bouwdagrapport";
import { nieuweRegel } from "../src/modules/monteur/uren";

const nu = new Date(2026, 11, 1, 18, 0);
const regel = (pnr: string, soort: "werk" | "reis", van: string, tot: string, projectnummer = "PRJ-0414") =>
  nieuweRegel({ personeelsnummer: pnr, datum: "2026-12-01", projectnummer, soort, van, tot });
const leden = [{ personeelsnummer: "1", naam: "A" }, { personeelsnummer: "2", naam: "B" }];

describe("bouwdagrapport", () => {
  it("telt per teamlid de uren op dit project op deze dag", () => {
    const regels = [regel("1", "reis", "06:00", "07:00"), regel("1", "werk", "07:00", "17:00"), regel("2", "werk", "07:30", "16:30"), regel("2", "werk", "17:00", "18:00", "WERKPLAATS")];
    expect(urenVoorRapport(regels, leden, "PRJ-0414", "2026-12-01", nu)).toEqual([
      { personeelsnummer: "1", naam: "A", van: "06:00", tot: "17:00", werk: 600, reis: 60 },
      { personeelsnummer: "2", naam: "B", van: "07:30", tot: "16:30", werk: 540, reis: 0 },
    ]);
  });

  it("vraagt om werkzaamheden, uren en een gestopte klok voor het tekenen", () => {
    const r = leegRapport("PRJ-0414", "2026-12-01");
    const leeg = urenVoorRapport([], leden, "PRJ-0414", "2026-12-01", nu);
    expect(ontbreekt(r, leeg)).toHaveLength(2);
    const loopt = urenVoorRapport([regel("1", "werk", "07:00", "")], leden, "PRJ-0414", "2026-12-01", nu);
    expect(ontbreekt({ ...r, werkzaamheden: "Dakmontage" }, loopt)).toEqual(["Er loopt nog een klok. Stop die eerst."]);
  });

  it("is pas vergrendeld als ook de klant heeft getekend", () => {
    const h = { naam: "X", beeld: "data:", getekendOp: nu.toISOString() };
    const r = leegRapport("PRJ-0414", "2026-12-01");
    expect(rapportStatus(undefined)).toBe("leeg");
    expect(rapportStatus(r)).toBe("concept");
    expect(rapportStatus({ ...r, monteur: { ...h, personeelsnummer: "1" } })).toBe("wacht op klant");
    expect(vergrendeld({ ...r, monteur: { ...h, personeelsnummer: "1" }, klant: h })).toBe(true);
  });
});
