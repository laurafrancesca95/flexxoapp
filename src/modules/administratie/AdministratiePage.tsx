// Module Administratie: ingediende urenbriefjes controleren naast de gepubliceerde planning (werk, reis,
// hotel of thuis) en het bouwdagrapport, goedkeuren of terugsturen, en uren en verlof klaarzetten voor Bemet.
import { useEffect, useState, type ReactNode } from "react";
import writeXlsxFile from "write-excel-file/browser";
import { Alert, Button, DataTable, Icon, StatTile, StatusBadge } from "../../brand";
import { useSession } from "../../app/session";
import { href, navigate } from "../../app/router";
import { store } from "../../core/store";
import type { Medewerker, Montageproject } from "../../core/data/exports";
import { dagVan, isoWeek, maandagVan, naarDate, plusDagen, weekSleutel, type Dag } from "../montageplanning/model";
import { usePlanning } from "../montageplanning/usePlanning";
import { useDemoPlanning } from "../montageplanning/demo";
import type { Publicatie } from "../montageplanning/publicatie";
import { VervoerIcoon, HotelIcoon } from "../montageplanning/ReisIcoon";
import { useUren, type Uren } from "../monteur/useUren";
import { urenTekst } from "../monteur/uren";
import { RapportStatusBadge } from "../monteur/BouwdagrapportPage";
import type { Bouwdagrapport } from "../monteur/bouwdagrapport";
import { STATUS_LABEL, STATUS_TONE, briefjeId, maandagVanWeek, metStap, nieuwBriefje, overzicht, totalen, type BriefjeStatus, type Weekbriefje } from "../monteur/weekbriefje";
import { useVerlof } from "../medewerker/useVerlof";
import { BemetExport } from "../medewerker/BemetExport";
import { BEMET_UREN_KOPPEN, aantalAfwijkingen, bemetUrenRegels, controleer, type ControleDag } from "./controle";
import { useDemoAdministratie } from "./demo";
import "../medewerker/medewerker.css";
import "../monteur/monteur.css";
import "./administratie.css";

const datumLang = (d: Dag) => naarDate(d).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" });
const datumKort = (d: Dag) => naarDate(d).toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
const stempel = (iso: string) => new Date(iso).toLocaleString("nl-NL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const naamVan = (m?: Medewerker) => (m ? `${m.voornaam} ${m.achternaam}` : "Onbekend");
const SOORT_LABEL = { werk: "Werk", reis: "Reisdag", "reis-werk": "Reis + werk", "werk-reis": "Werk + reis" } as const;

interface Ctx {
  uren: Uren;
  publicaties: Publicatie[];
  projecten: Map<string, Montageproject>;
  mensen: Map<string, Medewerker>;
  door: string;
}

export function AdministratiePage({ path }: { path: string }) {
  const { user, data } = useSession();
  const planning = usePlanning();
  const uren = useUren();
  const verlof = useVerlof();
  useDemoPlanning(planning);
  useDemoAdministratie(planning, uren);
  const [melding, setMelding] = useState<string | null>(null);
  const deel = path.split("/").slice(2);

  if (!user || !data || !planning.geladen || !uren.geladen || !verlof.geladen) return <p className="fx-muted">Laden…</p>;
  const ctx: Ctx = {
    uren, publicaties: planning.publicaties,
    projecten: new Map(data.rows.montageprojecten.map((p) => [p.projectnummer, p])),
    mensen: new Map(data.rows.medewerkers.map((m) => [m.personeelsnummer, m])),
    door: user.name,
  };
  const teControleren = uren.briefjes.filter((b) => b.status === "ingediend").length;
  const teExporteren = uren.briefjes.filter((b) => b.status === "goedgekeurd").length;
  const verlofTeExporteren = verlof.aanvragen.filter((a) => a.status === "goedgekeurd" && !a.geexporteerdOp);

  if (deel[0] === "briefje" && deel[1]) {
    const b = uren.briefjes.find((x) => x.id === decodeURIComponent(deel[1]));
    return b ? <BriefjeControle b={b} ctx={ctx} /> : <Alert tone="warning" title="Urenbriefje niet gevonden">Ga terug naar <a href={href("/administratie")}>de lijst</a>.</Alert>;
  }

  const tabs = [
    { id: "", label: "Urenbriefjes", teller: teControleren },
    { id: "uren-bemet", label: "Uren naar Bemet", teller: teExporteren },
    { id: "verlof-bemet", label: "Verlof naar Bemet", teller: verlofTeExporteren.length },
    { id: "rapporten", label: "Bouwdagrapporten" },
  ];
  const actief = tabs.some((t) => t.id === deel[0]) ? deel[0] : "";
  let inhoud: ReactNode;
  if (actief === "uren-bemet") inhoud = <UrenNaarBemet ctx={ctx} onMelding={setMelding} />;
  else if (actief === "verlof-bemet") inhoud = <BemetExport lijst={verlofTeExporteren} verlof={verlof} door={user.name} onMelding={setMelding} />;
  else if (actief === "rapporten") inhoud = <Rapporten ctx={ctx} />;
  else inhoud = <Briefjes ctx={ctx} />;

  return (
    <div className="adm">
      <nav className="cl-tabs" aria-label="Administratie">
        {tabs.map((t) => (
          <a key={t.id} href={href(t.id ? `/administratie/${t.id}` : "/administratie")} className={`cl-tab ${actief === t.id ? "is-actief" : ""}`} aria-current={actief === t.id ? "page" : undefined} onClick={() => setMelding(null)}>
            {t.label}
            {!!t.teller && <span className="cl-teller" aria-label={`${t.teller} open`}>{t.teller}</span>}
          </a>
        ))}
      </nav>
      {melding && <Alert tone="success" title={melding} />}
      {inhoud}
    </div>
  );
}

// ---- Week kiezen ------------------------------------------------------------------------
function useWeek() {
  const [maandag, setMaandag] = useState(() => {
    try {
      const w = sessionStorage.getItem("adm-week");
      const m = w ? maandagVanWeek(w) : null;
      if (m) return m;
    } catch { /* geen opslag */ }
    return plusDagen(maandagVan(dagVan(new Date())), -7);
  });
  useEffect(() => {
    try { sessionStorage.setItem("adm-week", weekSleutel(maandag)); } catch { /* geen opslag */ }
  }, [maandag]);
  return [maandag, setMaandag] as const;
}

function WeekKiezer({ maandag, onChange }: { maandag: Dag; onChange(d: Dag): void }) {
  return (
    <div className="adm-week">
      <span className="mt-prev"><Button variant="secondary" icon="chevron-right" label="Vorige week" onClick={() => onChange(plusDagen(maandag, -7))} /></span>
      <div className="adm-week-titel"><b>Week {isoWeek(maandag).week}</b><span className="body-sm fx-muted">{datumKort(maandag)} t/m {datumKort(plusDagen(maandag, 6))}</span></div>
      <Button variant="secondary" icon="chevron-right" label="Volgende week" onClick={() => onChange(plusDagen(maandag, 7))} />
    </div>
  );
}

// ---- Lijst urenbriefjes -------------------------------------------------------------------
type Filter = "te controleren" | "teruggestuurd" | "goedgekeurd" | "verwerkt" | "niet ingediend" | "alle";

function Briefjes({ ctx }: { ctx: Ctx }) {
  const [maandag, setMaandag] = useWeek();
  const [filter, setFilter] = useState<Filter>("te controleren");
  const week = weekSleutel(maandag);
  const pub = ctx.publicaties.find((p) => p.id === week);
  // Alle monteurs die deze week in de planning stonden, plus wie zelf een briefje heeft gemaakt.
  const pnrs = [...new Set([...(pub?.teams.flatMap((t) => t.leden) ?? []), ...ctx.uren.briefjes.filter((b) => b.week === week).map((b) => b.personeelsnummer)])];
  const rijen = pnrs.map((pnr) => {
    const opgeslagen = ctx.uren.briefjes.find((b) => b.id === briefjeId(week, pnr));
    const b = opgeslagen ?? nieuwBriefje(pub, pnr, week, maandag);
    const dagen = controleer(b, ctx.uren.regels, pub, ctx.uren.rapporten, ctx.projecten);
    const t = totalen(overzicht(b, ctx.uren.regels, pub));
    const status: BriefjeStatus | "niet ingediend" = !opgeslagen || b.status === "concept" ? "niet ingediend" : b.status;
    return {
      id: b.id, b, status, naam: naamVan(ctx.mensen.get(pnr)), team: b.team,
      werk: t.werk, reis: t.reis, hotel: b.dagen.filter((d) => d.hotel).length, afwijkingen: aantalAfwijkingen(dagen),
      ingediend: [...b.historie].reverse().find((h) => h.status === "ingediend")?.op,
    };
  }).sort((a, b) => (a.team ?? 99) - (b.team ?? 99) || a.naam.localeCompare(b.naam));
  const telt = (f: Filter) => rijen.filter((r) => f === "alle" || (f === "te controleren" ? r.status === "ingediend" : r.status === f)).length;
  const zicht = rijen.filter((r) => filter === "alle" || (filter === "te controleren" ? r.status === "ingediend" : r.status === filter));

  return (
    <section className="app-stack-sm adm-lijst">
      <WeekKiezer maandag={maandag} onChange={setMaandag} />
      <div className="adm-filters" role="group" aria-label="Filter">
        {(["te controleren", "teruggestuurd", "goedgekeurd", "verwerkt", "niet ingediend", "alle"] as Filter[]).map((f) => (
          <button key={f} type="button" className={`adm-filter ${filter === f ? "is-aan" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f[0].toUpperCase() + f.slice(1)} <span>{telt(f)}</span>
          </button>
        ))}
      </div>
      {!pub && <Alert tone="info" title="Geen gepubliceerde planning voor deze week" />}
      {zicht.length ? (
        <DataTable
          density="compact"
          rows={zicht}
          onRowClick={(r) => r.status !== "niet ingediend" && navigate(`/administratie/briefje/${encodeURIComponent(r.id)}`)}
          columns={[
            { key: "naam", label: "Monteur", render: (r) => <b>{r.naam}</b> },
            { key: "team", label: "Team", render: (r) => (r.team ? `Team ${r.team}` : "–") },
            { key: "werk", label: "Werk", numeric: true, render: (r) => urenTekst(r.werk) },
            { key: "reis", label: "Reis", numeric: true, render: (r) => urenTekst(r.reis) },
            { key: "hotel", label: "Hotel", numeric: true, render: (r) => r.hotel || "–" },
            { key: "af", label: "Afwijkingen", render: (r) => (r.afwijkingen ? <StatusBadge tone="warning">{r.afwijkingen}</StatusBadge> : <span className="fx-muted">Geen</span>) },
            { key: "op", label: "Ingediend", render: (r) => (r.ingediend ? stempel(r.ingediend) : "–") },
            { key: "status", label: "Status", render: (r) => (r.status === "niet ingediend" ? <StatusBadge tone="neutral">Niet ingediend</StatusBadge> : <StatusBadge tone={STATUS_TONE[r.status]}>{r.status === "ingediend" ? "Te controleren" : STATUS_LABEL[r.status]}</StatusBadge>) },
          ]}
        />
      ) : <p className="body fx-muted adm-leeg">Geen urenbriefjes in deze selectie.</p>}
    </section>
  );
}

// ---- Eén briefje controleren --------------------------------------------------------------
function BriefjeControle({ b, ctx }: { b: Weekbriefje; ctx: Ctx }) {
  useEffect(() => { window.scrollTo(0, 0); }, [b.id]);
  const pub = ctx.publicaties.find((p) => p.id === b.week);
  const dagen = controleer(b, ctx.uren.regels, pub, ctx.uren.rapporten, ctx.projecten);
  const t = totalen(overzicht(b, ctx.uren.regels, pub));
  const n = aantalAfwijkingen(dagen);
  const [terug, setTerug] = useState(false);
  const [opm, setOpm] = useState("");
  const naam = naamVan(ctx.mensen.get(b.personeelsnummer));
  const geplandWerkdagen = dagen.filter((d) => d.gepland.some((g) => g.soort !== "reis")).length;
  const kanBeoordelen = b.status === "ingediend";
  const zet = async (status: BriefjeStatus, opmerking?: string) => {
    await ctx.uren.bewaarBriefje(metStap(b, status, ctx.door, opmerking));
    navigate("/administratie");
  };
  const zichtbaar = dagen.filter((d) => d.gepland.length || d.regels.length || d.hotel || d.opmerking);

  return (
    <div className="adm app-stack-sm">
      <div><Button variant="quiet" onClick={() => navigate("/administratie")}><span className="mt-terug"><Icon name="chevron-right" /></span>Terug naar de lijst</Button></div>
      <section className="adm-kop">
        <div>
          <span className="label fx-muted">Urenbriefje week {Number(b.week.slice(-2))} · {datumKort(b.maandag)} t/m {datumKort(plusDagen(b.maandag, 6))}</span>
          <h2 className="h2">{naam}</h2>
          <span className="body-sm fx-muted">{b.team ? `Team ${b.team}` : "Geen team"}{b.bouwleider ? " · bouwleider" : ""} · startpunt {b.startpunt.toLowerCase()} · personeelsnr. {b.personeelsnummer}</span>
        </div>
        <StatusBadge tone={STATUS_TONE[b.status]}>{b.status === "ingediend" ? "Te controleren" : STATUS_LABEL[b.status]}</StatusBadge>
      </section>
      <div className="adm-tegels">
        <StatTile label="Werk" value={urenTekst(t.werk).replace(" u", "")} unit="u" foot={`${geplandWerkdagen} geplande werkdagen`} />
        <StatTile label="Reis" value={urenTekst(t.reis).replace(" u", "")} unit="u" />
        <StatTile label="Hotelnachten" value={b.dagen.filter((d) => d.hotel).length} foot={`Gepland: ${dagen.filter((d) => d.geplandHotel).length}`} />
        <StatTile label="Privé-km" value={b.dagen.reduce((s, d) => s + d.priveKm, 0)} unit="km" />
        <StatTile label="Afwijkingen" value={n} foot={n ? "Zie de dagen hieronder" : "Alles klopt met planning en rapport"} />
      </div>

      {zichtbaar.map((d) => <ControleDagKaart key={d.datum} d={d} ctx={ctx} pnr={b.personeelsnummer} />)}

      {b.historie.length > 0 && (
        <section className="mt-blok">
          <h3 className="h3">Verloop</h3>
          <ol className="wb-historie">
            {b.historie.map((h, k) => <li key={k}><StatusBadge tone={STATUS_TONE[h.status]}>{STATUS_LABEL[h.status]}</StatusBadge> {h.door} · {stempel(h.op)}{h.opmerking ? ` · "${h.opmerking}"` : ""}</li>)}
          </ol>
        </section>
      )}

      {kanBeoordelen && (
        <div className="ub-acties adm-acties">
          {terug ? (
            <>
              <label className="fx-field adm-terug">
                <span className="fx-label">Waarom gaat het terug naar {naam.split(" ")[0]}?</span>
                <input className="fx-input" autoFocus value={opm} onChange={(e) => setOpm(e.target.value)} placeholder="Bijv. reistijd vrijdag ontbreekt, hotel klopt niet" />
              </label>
              <div className="mt-knoppen">
                <Button variant="secondary" onClick={() => setTerug(false)}>Annuleren</Button>
                <Button variant="primary" icon="send" disabled={!opm.trim()} onClick={() => zet("teruggestuurd", opm.trim())}>Terugsturen</Button>
              </div>
            </>
          ) : (
            <>
              <span className="body-sm fx-muted">{n ? `${n} ${n === 1 ? "afwijking" : "afwijkingen"}. Controleer ze voor je goedkeurt.` : "Geen afwijkingen gevonden."}</span>
              <div className="mt-knoppen">
                <Button variant="secondary" onClick={() => setTerug(true)}>Terugsturen</Button>
                <Button variant="primary" icon="check" onClick={() => zet("goedgekeurd")}>Goedkeuren</Button>
              </div>
            </>
          )}
        </div>
      )}
      {b.status === "goedgekeurd" && <Alert tone="success" title="Goedgekeurd">Staat klaar onder Uren naar Bemet.</Alert>}
    </div>
  );
}

function ControleDagKaart({ d, ctx, pnr }: { d: ControleDag; ctx: Ctx; pnr: string }) {
  const opmerkingen = ctx.uren.opmerkingen.filter((o) => o.personeelsnummer === pnr && o.datum === d.datum);
  return (
    <section className={`adm-dag ${d.afwijkingen.some((a) => a.ernst === "let op") ? "is-afwijking" : ""}`}>
      <div className="adm-dagkop">
        <b className="mt-hoofdletter">{datumLang(d.datum)}</b>
        <span className="body-sm"><b>{urenTekst(d.werk)}</b> werk · <b>{urenTekst(d.reis)}</b> reis</span>
      </div>
      {d.afwijkingen.length > 0 && (
        <ul className="adm-afwijkingen">
          {d.afwijkingen.map((a, k) => <li key={k} className={a.ernst === "let op" ? "is-letop" : "is-info"}><Icon name={a.ernst === "let op" ? "alert" : "info"} />{a.tekst}</li>)}
        </ul>
      )}
      <div className="adm-kolommen">
        <div className="adm-kolom">
          <span className="label fx-muted">Planning</span>
          {d.gepland.length ? d.gepland.map((g) => {
            const p = ctx.projecten.get(g.projectnummer);
            return (
              <div key={g.projectnummer} className="adm-plan">
                <b>{p ? `${p.plaats} (${p.land})` : g.projectnummer}</b> <span className="fx-code">{g.projectnummer}</span>
                <div className="body-sm">{g.fase}</div>
                <div className="adm-chips">
                  <span className={`mt-soort is-${g.soort}`}>{SOORT_LABEL[g.soort]}</span>
                  <span className="adm-chip">{g.verblijf === "Hotel" ? <><HotelIcoon />Hotel</> : <><Icon name="home" />Thuis</>}</span>
                </div>
                {g.reizen.map((r) => (
                  <div key={r.id} className="body-sm adm-reis"><VervoerIcoon vervoer={r.vervoer} />{r.soort}: {r.vervoer.toLowerCase()}{r.vertrek ? ` ${r.vertrek}` : ""}{r.aankomst ? `–${r.aankomst}` : ""}{r.details ? ` · ${r.details}` : ""}</div>
                ))}
              </div>
            );
          }) : <p className="body-sm fx-muted">Niets gepland.</p>}
          <div className="body-sm">Hotelnacht gepland: <b>{d.geplandHotel ? "ja" : "nee"}</b></div>
        </div>
        <div className="adm-kolom">
          <span className="label fx-muted">Urenbriefje</span>
          {d.regels.length ? (
            <ul className="adm-regels">
              {d.regels.map((r) => (
                <li key={r.id} className={`is-${r.soort}`}>
                  <span className="adm-tijd">{r.van}–{r.tot || "…"}</span>
                  <span>{r.soort === "werk" ? "Werk" : `Reis${r.vervoer ? ` (${r.vervoer.toLowerCase()}${r.chauffeur ? ", chauffeur" : ""})` : ""}`} · {r.projectnummer === "WERKPLAATS" ? "Werkplaats" : r.projectnummer}{r.extra && <span className="mt-extra">Extra</span>}{r.bron === "handmatig" && <span className="adm-bron">achteraf</span>}
                    {r.omschrijving && <span className="caption fx-muted adm-oms">{r.omschrijving}</span>}</span>
                </li>
              ))}
            </ul>
          ) : <p className="body-sm fx-muted">Geen uren.</p>}
          <div className="body-sm">Hotelovernachting: <b>{d.hotel ? "ja" : "nee"}</b>{d.priveKm ? <> · privé-km: <b>{d.priveKm}</b></> : null}</div>
          {d.opmerking && <p className="body-sm adm-opm"><Icon name="info" />{d.opmerking}</p>}
          {opmerkingen.map((o) => <p key={o.id} className="body-sm adm-opm"><Icon name="file" />{o.tekst} <span className="caption fx-muted">({stempel(o.gemaakt)})</span></p>)}
        </div>
        <div className="adm-kolom">
          <span className="label fx-muted">Bouwdagrapport</span>
          {d.rapporten.length ? d.rapporten.map((r) => (
            <div key={r.projectnummer} className="adm-rapport">
              <div className="adm-chips"><span className="fx-code">{r.projectnummer}</span><RapportStatusBadge r={r.rapport} /></div>
              {r.uren && <div className="body-sm">Deze monteur: {r.uren.van}–{r.uren.tot} · <b>{urenTekst(r.uren.werk)}</b> werk</div>}
              {r.rapport?.werkzaamheden && <div className="body-sm">{r.rapport.werkzaamheden}</div>}
              {r.rapport?.bijzonderheden && <div className="body-sm fx-muted">{r.rapport.bijzonderheden}</div>}
              {r.rapport && <RapportHandtekeningen r={r.rapport} />}
            </div>
          )) : <p className="body-sm fx-muted">Geen project gepland.</p>}
        </div>
      </div>
    </section>
  );
}

function RapportHandtekeningen({ r }: { r: Bouwdagrapport }) {
  if (!r.monteur && !r.klant) return null;
  return (
    <div className="adm-handtekeningen">
      {r.monteur && <figure><img src={r.monteur.beeld} alt={`Handtekening ${r.monteur.naam}`} /><figcaption className="caption">{r.monteur.naam}</figcaption></figure>}
      {r.klant && <figure><img src={r.klant.beeld} alt={`Handtekening ${r.klant.naam}`} /><figcaption className="caption">Klant: {r.klant.naam}</figcaption></figure>}
    </div>
  );
}

// ---- Uren naar Bemet ---------------------------------------------------------------------
interface UrenExport { id: string; op: string; door: string; briefjes: string[]; regels: number }

function UrenNaarBemet({ ctx, onMelding }: { ctx: Ctx; onMelding(m: string): void }) {
  const [bezig, setBezig] = useState(false);
  const [eerder, setEerder] = useState<UrenExport[]>([]);
  useEffect(() => { store.get<UrenExport>("adm-uren-exports").then(setEerder); }, []);
  const klaar = ctx.uren.briefjes.filter((b) => b.status === "goedgekeurd").sort((a, b) => a.week.localeCompare(b.week) || a.personeelsnummer.localeCompare(b.personeelsnummer));
  const regels = bemetUrenRegels(klaar, ctx.uren.regels, ctx.mensen);
  const totaal = regels.reduce((s, r) => s + r.uren, 0);

  const exporteer = async () => {
    setBezig(true);
    try {
      const nu = new Date();
      const st = `${nu.getFullYear()}${String(nu.getMonth() + 1).padStart(2, "0")}${String(nu.getDate()).padStart(2, "0")}-${String(nu.getHours()).padStart(2, "0")}${String(nu.getMinutes()).padStart(2, "0")}`;
      const sheet = [
        BEMET_UREN_KOPPEN.map((h) => ({ value: h, fontWeight: "bold" as const })),
        ...regels.map((r) => [r.personeelsnummer, r.naam, r.week, { value: r.datum, type: Date, format: "dd-mm-yyyy" }, r.projectnummer, r.soort, r.van, r.tot, r.uren, r.extra, r.vervoer, r.chauffeur, r.hotel, r.priveKm, r.opmerking]),
      ];
      await writeXlsxFile(sheet as never, { sheet: "Uren", stickyRowsCount: 1 }).toFile(`Uren_import_Bemet_${st}.xlsx`);
      for (const b of klaar) await ctx.uren.bewaarBriefje(metStap(b, "verwerkt", ctx.door, `Export ${st}`, nu));
      const e: UrenExport = { id: `UREN-${st}`, op: nu.toISOString(), door: ctx.door, briefjes: klaar.map((b) => b.id), regels: regels.length };
      await store.put("adm-uren-exports", e);
      setEerder((x) => [...x, e]);
      onMelding(`${klaar.length} urenbriefjes (${regels.length} regels, ${totaal.toLocaleString("nl-NL")} uur) klaargezet voor Bemet.`);
    } finally {
      setBezig(false);
    }
  };

  return (
    <section className="app-stack-sm" aria-label="Uren naar Bemet">
      <p className="body-sm fx-muted">Goedgekeurde urenbriefjes die nog niet in Bemet staan. De export heeft één regel per tijdblok (werk of reis, per project). Na het downloaden staan de briefjes op verwerkt en kan de monteur er niets meer aan wijzigen.</p>
      {!klaar.length ? (
        <Alert tone="success" title="Alles staat in Bemet">Er zijn geen goedgekeurde urenbriefjes die nog geëxporteerd moeten worden.</Alert>
      ) : (
        <>
          <DataTable
            density="compact"
            rows={klaar.map((b) => {
              const t = totalen(overzicht(b, ctx.uren.regels, ctx.publicaties.find((p) => p.id === b.week)));
              return { id: b.id, naam: naamVan(ctx.mensen.get(b.personeelsnummer)), week: Number(b.week.slice(-2)), werk: t.werk, reis: t.reis, door: b.historie[b.historie.length - 1]?.door ?? "" };
            })}
            columns={[
              { key: "naam", label: "Monteur", render: (r) => <b>{r.naam}</b> },
              { key: "week", label: "Week" },
              { key: "werk", label: "Werk", numeric: true, render: (r) => urenTekst(r.werk) },
              { key: "reis", label: "Reis", numeric: true, render: (r) => urenTekst(r.reis) },
              { key: "door", label: "Goedgekeurd door" },
            ]}
          />
          <div className="mt-knoppen"><Button variant="primary" icon="file" disabled={bezig} onClick={exporteer}>{bezig ? "Bezig…" : `Exporteer ${regels.length} regels naar Excel`}</Button></div>
        </>
      )}
      {eerder.length > 0 && (
        <div>
          <span className="label">Eerdere exports</span>
          <ul className="adm-exports">{[...eerder].sort((a, b) => b.op.localeCompare(a.op)).slice(0, 6).map((e) => <li key={e.id} className="body-sm">{stempel(e.op)} · {e.door} · {e.briefjes.length} briefjes, {e.regels} regels</li>)}</ul>
        </div>
      )}
    </section>
  );
}

// ---- Bouwdagrapporten inzien ---------------------------------------------------------------
function Rapporten({ ctx }: { ctx: Ctx }) {
  const [maandag, setMaandag] = useWeek();
  const [open, setOpen] = useState<string | null>(null);
  const eind = plusDagen(maandag, 7);
  const lijst = ctx.uren.rapporten.filter((r) => r.datum >= maandag && r.datum < eind).sort((a, b) => a.datum.localeCompare(b.datum) || a.projectnummer.localeCompare(b.projectnummer));
  return (
    <section className="app-stack-sm">
      <WeekKiezer maandag={maandag} onChange={setMaandag} />
      {!lijst.length && <p className="body fx-muted adm-leeg">Geen bouwdagrapporten in deze week.</p>}
      <ul className="adm-rapportlijst">
        {lijst.map((r) => {
          const p = ctx.projecten.get(r.projectnummer);
          const uit = open === r.id;
          return (
            <li key={r.id}>
              <button type="button" className="adm-rapportrij" aria-expanded={uit} onClick={() => setOpen(uit ? null : r.id)}>
                <span className="mt-hoofdletter">{datumLang(r.datum)}</span>
                <b>{p ? `${p.plaats} (${p.land})` : r.projectnummer}</b>
                <span className="fx-code">{r.projectnummer}</span>
                <span>{r.team ? `Team ${r.team}` : ""}</span>
                <RapportStatusBadge r={r} />
                <Icon name="chevron-right" className={`adm-pijl ${uit ? "is-open" : ""}`} />
              </button>
              {uit && (
                <div className="adm-rapportdetail">
                  <table className="bd-tabel">
                    <thead><tr><th>Monteur</th><th>Van</th><th>Tot</th><th>Werk</th><th>Reis</th></tr></thead>
                    <tbody>{(r.uren ?? []).map((u) => <tr key={u.personeelsnummer}><td>{u.naam}</td><td>{u.van || "–"}</td><td>{u.tot || "–"}</td><td>{u.werk ? urenTekst(u.werk) : "–"}</td><td>{u.reis ? urenTekst(u.reis) : "–"}</td></tr>)}</tbody>
                  </table>
                  {!r.uren && <p className="body-sm fx-muted">Nog niet getekend: uren nog niet vastgelegd.</p>}
                  <dl className="mt-dl">
                    <div><dt className="label">Werkzaamheden</dt><dd>{r.werkzaamheden || "–"}</dd></div>
                    <div><dt className="label">Bijzonderheden</dt><dd>{r.bijzonderheden || "–"}</dd></div>
                    <div><dt className="label">Meerwerk</dt><dd>{r.meerwerk || "–"}</dd></div>
                  </dl>
                  <RapportHandtekeningen r={r} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
