// Alleen testomgeving: vult bij het eerste bezoek de vorige week met geklokte uren, bouwdagrapporten
// en ingediende urenbriefjes, zodat de administratie direct iets te controleren heeft.
// Er zitten bewust een paar afwijkingen in (langer gewerkt dan het rapport, extra werk, hotel vergeten).
import { useEffect, useRef } from "react";
import { useSession } from "../../app/session";
import { isTestMode } from "../../core/config";
import { store } from "../../core/store";
import { dagVan, maandagVan, plusDagen, weekSleutel } from "../montageplanning/model";
import type { Planning } from "../montageplanning/usePlanning";
import { weekVanMonteur } from "../montageplanning/publicatie";
import { dagSoort, reizenVoor, verblijfVan } from "../montageplanning/reis";
import { leegRapport, urenVoorRapport, type Bouwdagrapport } from "../monteur/bouwdagrapport";
import { nieuweRegel, type Uurregel } from "../monteur/uren";
import type { Uren } from "../monteur/useUren";
import { metStap, nieuwBriefje } from "../monteur/weekbriefje";

const C = "adm-instellingen";
const krabbel = (n: number) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="90"><path d="M10 ${60 - n % 7} C 40 10, 60 90, 90 45 S 140 ${20 + n % 30}, 170 55 S 230 30, 280 ${50 + n % 11}" fill="none" stroke="#1b2a22" stroke-width="2.5" stroke-linecap="round"/></svg>`)}`;

export function useDemoAdministratie(planning: Planning, uren: Uren) {
  const { data } = useSession();
  const bezig = useRef(false);
  useEffect(() => {
    if (!isTestMode || !planning.geladen || !uren.geladen || !data || bezig.current) return;
    const maandag = plusDagen(maandagVan(dagVan(new Date())), -7);
    const week = weekSleutel(maandag);
    const pub = planning.publicaties.find((p) => p.id === week);
    if (!pub) return;
    bezig.current = true;
    (async () => {
      const [inst] = await store.get<{ id: string; gevuld?: string }>(C);
      if (inst?.gevuld === week) return;
      const projecten = new Map(data.rows.montageprojecten.map((p) => [p.projectnummer, p]));
      const mensen = new Map(data.rows.medewerkers.map((m) => [m.personeelsnummer, m]));
      const naam = (p: string) => `${mensen.get(p)?.voornaam ?? ""} ${mensen.get(p)?.achternaam ?? ""}`.trim();
      const leden = pub.teams.flatMap((t) => t.leden);
      const regels: Uurregel[] = [];
      const plan = (pnr: string, datum: string, projectnummer: string, soort: "werk" | "reis", van: string, tot: string, x: Partial<Uurregel> = {}) =>
        regels.push(nieuweRegel({ personeelsnummer: pnr, datum, projectnummer, soort, van, tot, bron: "klok", ...x }));

      // 1. Uren zoals gepland.
      for (const pnr of leden) {
        const mijn = weekVanMonteur(pub, pnr);
        for (const i of mijn?.inzet ?? []) {
          const verblijf = verblijfVan(i, projecten.get(i.projectnummer));
          for (const dag of i.dagen.filter((d) => d.datum >= maandag && d.datum < plusDagen(maandag, 7))) {
            const s = dagSoort({ ...i, verblijf }, dag);
            const r = reizenVoor(i, pnr).find((x) => x.datum === dag.datum);
            const vervoer = r?.vervoer ?? "Bus";
            if (s === "reis") plan(pnr, dag.datum, i.projectnummer, "reis", r?.vertrek || "06:00", r?.aankomst || "12:00", { vervoer, omschrijving: "Aanreis" });
            if (s === "reis-werk") plan(pnr, dag.datum, i.projectnummer, "reis", r?.vertrek || "05:30", "07:00", { vervoer });
            if (s !== "reis") plan(pnr, dag.datum, i.projectnummer, "werk", "07:00", s === "werk-reis" ? "15:00" : "17:00", { omschrijving: dag.fase.replace(/ \+ thuisreis$/i, "") });
            if (s === "werk-reis") plan(pnr, dag.datum, i.projectnummer, "reis", "15:00", r?.aankomst || "20:00", { vervoer, omschrijving: "Thuisreis" });
          }
        }
      }

      // 2. Bouwdagrapporten, getekend door bouwleider en klant (op basis van de geplande uren).
      const rapporten: Bouwdagrapport[] = [];
      for (const i of pub.inzet) {
        const team = pub.teams.find((t) => t.nummer === i.team);
        if (!team?.bouwleider) continue;
        const ploeg = team.leden.map((p) => ({ personeelsnummer: p, naam: naam(p) }));
        i.dagen.filter((d) => d.datum >= maandag && d.datum < plusDagen(maandag, 7) && !/^Aanreis$/.test(d.fase)).forEach((d, k) => {
          if ((i.team + k) % 5 === 4) return; // af en toe geen rapport
          const op = `${d.datum}T17:05:00`;
          rapporten.push(leegRapport(i.projectnummer, d.datum, {
            team: team.nummer, werkzaamheden: d.fase, bijzonderheden: k === 1 ? "Klant later aanwezig, poort pas om 07:30 open." : "",
            uren: urenVoorRapport(regels, ploeg, i.projectnummer, d.datum),
            monteur: { personeelsnummer: team.bouwleider!, naam: naam(team.bouwleider!), beeld: krabbel(i.team + k), getekendOp: op },
            klant: { naam: "Bedrijfsleider klant", beeld: krabbel(i.team * 7 + k), getekendOp: op },
          }));
        });
      }

      // 3. Afwijkingen en briefjes.
      const briefjes = leden.map((pnr, n) => {
        const eigen = regels.filter((r) => r.personeelsnummer === pnr);
        const werkdagen = [...new Set(eigen.filter((r) => r.soort === "werk").map((r) => r.datum))].sort();
        if (n % 4 === 1 && werkdagen[1]) {
          const r = eigen.find((x) => x.datum === werkdagen[1] && x.soort === "werk" && x.tot === "17:00");
          if (r) r.tot = "18:30"; // langer gewerkt dan in het bouwdagrapport
        }
        if (n % 5 === 2 && werkdagen.length) plan(pnr, werkdagen[werkdagen.length - 1], "WERKPLAATS", "werk", "17:00", "18:00", { extra: true, bron: "handmatig", omschrijving: "Hoogwerker terugbrengen" });
        let b = nieuwBriefje(pub, pnr, week, maandag);
        if (n % 6 === 3) b = { ...b, dagen: b.dagen.map((d, k) => (k === 4 ? { ...d, hotel: !d.hotel } : d)) };
        if (n % 3 === 0) b = { ...b, dagen: b.dagen.map((d, k) => (k === 0 ? { ...d, priveKm: 34 } : d)) };
        const ingediendOp = new Date(`${plusDagen(maandag, 4)}T18:${String(10 + n).padStart(2, "0")}:00`);
        return n % 7 === 6 ? b : metStap(b, "ingediend", naam(pnr), undefined, ingediendOp);
      });

      await uren.bewaar(regels);
      for (const r of rapporten) await uren.bewaarRapport(r);
      for (const b of briefjes) await uren.bewaarBriefje(b);
      await store.put(C, { id: C, gevuld: week });
    })();
  }, [planning.geladen, uren.geladen, data, planning.publicaties.length]); // eslint-disable-line react-hooks/exhaustive-deps
}
