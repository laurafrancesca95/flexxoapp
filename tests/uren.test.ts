import { describe, expect, it } from "vitest";
import { duurMin, fouten, kanInvullen, kanKlokken, lopendeKlok, nieuweRegel, startKlok, stopKlok, totaal } from "../src/modules/monteur/uren";

const di = new Date(2026, 11, 1, 9, 30); // dinsdag 1 december 09:30
const basis = { personeelsnummer: "1007", projectnummer: "PRJ-0414" } as const;

describe("uren van de monteur", () => {
  it("klokken alleen vandaag; invullen vandaag en eerder in dezelfde week", () => {
    expect(kanKlokken("2026-12-01", di)).toBe(true);
    expect(kanKlokken("2026-11-30", di)).toBe(false);
    expect(kanInvullen("2026-11-30", di)).toBe(true); // maandag
    expect(kanInvullen("2026-12-01", di)).toBe(true);
    expect(kanInvullen("2026-12-02", di)).toBe(false); // toekomst
    expect(kanInvullen("2026-11-27", di)).toBe(false); // vorige week
    expect(kanInvullen("2026-11-30", di, true)).toBe(false); // week al ingediend
  });

  it("start de klok en stopt een klok die nog liep", () => {
    const [eerste] = startKlok([], { ...basis, soort: "reis" }, new Date(2026, 11, 1, 6, 0));
    expect(eerste).toMatchObject({ datum: "2026-12-01", van: "06:00", tot: "", bron: "klok" });
    const r = startKlok([eerste], { ...basis, soort: "werk" }, new Date(2026, 11, 1, 7, 15));
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ id: eerste.id, tot: "07:15" });
    expect(r[1]).toMatchObject({ soort: "werk", van: "07:15", tot: "" });
    expect(lopendeKlok([r[0], r[1]], "1007")?.id).toBe(r[1].id);
  });

  it("telt een lopende klok tot nu en splitst werk en reis", () => {
    const werk = nieuweRegel({ ...basis, datum: "2026-12-01", soort: "werk", van: "07:00" });
    const reis = nieuweRegel({ ...basis, datum: "2026-12-01", soort: "reis", van: "05:30", tot: "07:00" });
    expect(duurMin(werk, di)).toBe(150);
    expect(totaal([werk, reis], di)).toEqual({ werk: 150, reis: 90, totaal: 240 });
  });

  it("een klok die van gisteren is blijven lopen stopt om 23:59 van die dag", () => {
    const oud = nieuweRegel({ ...basis, datum: "2026-11-30", soort: "werk", van: "07:00" });
    expect(stopKlok(oud, di).tot).toBe("23:59");
  });

  it("controleert tijden, order en overlap", () => {
    const a = nieuweRegel({ ...basis, datum: "2026-11-30", soort: "werk", van: "07:00", tot: "12:00" });
    const b = nieuweRegel({ ...basis, datum: "2026-11-30", soort: "werk", van: "11:30", tot: "17:00" });
    expect(fouten(b, [a, b])).toContain("Overlapt met andere uren op deze dag.");
    expect(fouten({ ...b, van: "12:00" }, [a, b])).toEqual([]);
    expect(fouten({ ...b, tot: "10:00", van: "12:00" }, [a])).toContain("Eindtijd moet na de begintijd liggen.");
    expect(fouten({ ...b, projectnummer: "" }, [])).toContain("Kies een order of de werkplaats.");
  });
});
