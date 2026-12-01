import { describe, expect, it } from "vitest";
import type { Montageproject } from "../src/core/data/exports";
import { STANDAARD_FASEN, nieuweInzet, verschuif } from "../src/modules/montageplanning/model";
import { dagSoort, hotelOp, nachten, pasReisAan, reisOpen, standaardReis, vervoerVoorstel } from "../src/modules/montageplanning/reis";
import { maakPublicatie, weekInhoud } from "../src/modules/montageplanning/publicatie";

const project = (x: Partial<Montageproject> = {}): Montageproject => ({
  projectnummer: "PRJ-0001", omschrijving: "Dak", soort: "Nieuwbouw", klant: "Testklant", land: "FR", plaats: "Testville",
  status: "In productie", gewensteStart: new Date(2026, 10, 30), vcUrenWerk: 120, vcUrenReis: 24, ...x,
});

describe("reis en verblijf", () => {
  it("stelt thuis voor in NL en hotel met heen- en terugreis daarbuiten", () => {
    const nl = nieuweInzet(project({ land: "NL" }), 1, "2026-11-30", 3, STANDAARD_FASEN);
    expect(nl.verblijf).toBe("Thuis");
    expect(nl.reizen).toEqual([]);
    const fr = nieuweInzet(project(), 1, "2026-11-30", 3, STANDAARD_FASEN);
    expect(fr.verblijf).toBe("Hotel");
    expect(fr.reizen?.map((r) => [r.soort, r.datum, r.vervoer])).toEqual([["Heenreis", "2026-11-30", "Vlucht"], ["Terugreis", fr.dagen.at(-1)!.datum, "Vlucht"]]);
    expect(fr.hotels?.[0]).toMatchObject({ vanaf: "2026-11-30", tot: fr.dagen.at(-1)!.datum, geboekt: false });
    expect(vervoerVoorstel({ land: "DE" })).toBe("Bus");
  });

  it("telt nachten zonder de vertrekdag en vindt het hotel per nacht en per monteur", () => {
    const h = { vanaf: "2026-11-30", tot: "2026-12-03", monteurs: ["1007"] };
    expect(nachten(h)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
    const i = { hotels: [{ id: "h", naam: "", adres: "", geboekt: true, bijlagen: [], ...h }] };
    expect(hotelOp(i, "2026-12-02", "1007")).toBeTruthy();
    expect(hotelOp(i, "2026-12-03", "1007")).toBeUndefined();
    expect(hotelOp(i, "2026-12-01", "1008")).toBeUndefined();
  });

  it("kleurt reisdagen, dagen met reis en werk, en werkdagen", () => {
    const i = nieuweInzet(project(), 1, "2026-11-30", 3, STANDAARD_FASEN);
    expect(dagSoort(i, i.dagen[0])).toBe("reis"); // aparte aanreisdag
    expect(dagSoort(i, i.dagen[1])).toBe("werk");
    expect(dagSoort(i, i.dagen.at(-1)!)).toBe("werk-reis");
    const zonder = nieuweInzet(project(), 1, "2026-11-30", 3, STANDAARD_FASEN, { aanreis: false });
    expect(dagSoort(zonder, zonder.dagen[0])).toBe("reis-werk");
    expect(dagSoort({ ...zonder, verblijf: "Thuis" }, zonder.dagen[0])).toBe("werk");
  });

  it("meldt wat nog geregeld moet worden; eigen bus hoeft niet geboekt", () => {
    const i = nieuweInzet(project(), 1, "2026-11-30", 3, STANDAARD_FASEN);
    expect(reisOpen(i)).toEqual(["2 reizen nog boeken", "Hotel nog boeken"]);
    const bus = { ...i, reizen: i.reizen!.map((r) => ({ ...r, vervoer: "Bus" as const })), hotels: i.hotels!.map((h) => ({ ...h, geboekt: true })) };
    expect(reisOpen(bus)).toEqual([]);
    expect(reisOpen({ verblijf: "Hotel", reizen: [], hotels: [] })).toEqual(["Heenreis vastleggen", "Terugreis vastleggen", "Hotel vastleggen"]);
    expect(reisOpen({ verblijf: "Thuis" })).toEqual([]);
  });

  it("met de bus per week heen en terug, bij vliegen doorlopend hotel", () => {
    const vlucht = nieuweInzet(project({ vcUrenWerk: 240 }), 1, "2026-11-30", 3, STANDAARD_FASEN);
    expect(vlucht.reizen?.map((r) => `${r.soort} ${r.datum}`)).toEqual(["Heenreis 2026-11-30", "Terugreis 2026-12-10"]);
    expect(vlucht.hotels?.map((h) => nachten(h).length)).toEqual([10]);
    const i = nieuweInzet(project({ vcUrenWerk: 240, land: "DE" }), 1, "2026-11-30", 3, STANDAARD_FASEN); // aanreis + 8 werkdagen
    expect(i.reizen?.map((r) => `${r.soort} ${r.datum}`)).toEqual([
      "Heenreis 2026-11-30", "Terugreis 2026-12-04", "Heenreis 2026-12-07", "Terugreis 2026-12-10",
    ]);
    expect(i.hotels?.map((h) => nachten(h).length)).toEqual([4, 3]);
    const weekend = nieuweInzet(project({ vcUrenWerk: 240, land: "DE" }), 1, "2026-11-30", 3, STANDAARD_FASEN, { weekend: true });
    expect(weekend.reizen).toHaveLength(2);
  });

  it("bouwt een niet aangepaste reis opnieuw op bij verschuiven", () => {
    const i = nieuweInzet(project(), 1, "2026-11-30", 3, STANDAARD_FASEN);
    const later = verschuif(i.dagen, "2026-12-03", false); // do t/m wo: over het weekend heen
    expect(pasReisAan(i, later).reizen?.map((r) => r.datum)).toEqual(["2026-12-03", "2026-12-09"]);
    expect(pasReisAan(i, later).reizen?.[0].vervoer).toBe("Vlucht");
    const bus = nieuweInzet(project({ land: "DE" }), 1, "2026-11-30", 3, STANDAARD_FASEN);
    expect(pasReisAan(bus, verschuif(bus.dagen, "2026-12-03", false)).reizen?.map((r) => r.datum)).toEqual(["2026-12-03", "2026-12-04", "2026-12-07", "2026-12-09"]);
  });

  it("schuift een aangepaste reis en hotel mee als de inzet verschuift of langer wordt", () => {
    const i = { ...nieuweInzet(project(), 1, "2026-11-30", 3, STANDAARD_FASEN), reisAangepast: true };
    const later = verschuif(i.dagen, "2026-12-07", false);
    const n = pasReisAan(i, later);
    expect(n.reizen?.map((r) => r.datum)).toEqual([later[0].datum, later.at(-1)!.datum]);
    expect(n.hotels?.[0]).toMatchObject({ vanaf: later[0].datum, tot: later.at(-1)!.datum });
    const langer = [...i.dagen, { datum: "2026-12-10", fase: "Restwerkzaamheden" }];
    expect(pasReisAan(i, langer).reizen?.[1].datum).toBe("2026-12-10");
  });

  it("een gewijzigde boeking telt als wijziging bij opnieuw publiceren", () => {
    const i = nieuweInzet(project(), 1, "2026-11-30", 3, STANDAARD_FASEN);
    const w = "2026-W49";
    const eerste = maakPublicatie(w, "2026-11-30", weekInhoud("2026-11-30", [i], [], [], w), undefined, "t");
    const geboekt = { ...i, hotels: i.hotels!.map((h) => ({ ...h, geboekt: true, naam: "Hotel Test" })) };
    const tweede = maakPublicatie(w, "2026-11-30", weekInhoud("2026-11-30", [geboekt], [], [], w), eerste, "t");
    expect(tweede.gewijzigd).toEqual([i.id]);
  });

  it("standaardReis zonder hotel bij verblijf thuis", () => {
    expect(standaardReis(project(), [{ datum: "2026-11-30", fase: "x" }], "Thuis")).toEqual({ verblijf: "Thuis", reizen: [], hotels: [] });
  });
});
