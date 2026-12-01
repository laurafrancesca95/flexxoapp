// Bouwdagrapport invullen en laten aftekenen, op de tablet op de bouwplaats.
import { useEffect, useRef, useState } from "react";
import { Alert, Button, Icon, StatusBadge } from "../../brand";
import { navigate } from "../../app/router";
import type { Medewerker, Montageproject } from "../../core/data/exports";
import { dagVan, maandagVan, naarDate, weekSleutel, type Dag } from "../montageplanning/model";
import type { Publicatie } from "../montageplanning/publicatie";
import { leegRapport, ontbreekt, rapportId, rapportStatus, urenVoorRapport, vergrendeld, type Bouwdagrapport, type Handtekening } from "./bouwdagrapport";
import { urenTekst } from "./uren";
import type { Uren } from "./useUren";

const datumLang = (d: Dag) => naarDate(d).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const stempel = (iso: string) => new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const naamVan = (m?: Medewerker) => (m ? `${m.voornaam} ${m.achternaam}` : "Onbekend");

const STATUS_TONE = { leeg: "neutral", concept: "neutral", "wacht op klant": "warning", getekend: "success" } as const;

export function RapportStatusBadge({ r }: { r?: Bouwdagrapport }) {
  const s = rapportStatus(r);
  return <StatusBadge tone={STATUS_TONE[s]}>{s === "leeg" ? "Nog niet ingevuld" : s === "concept" ? "Concept" : s === "wacht op klant" ? "Wacht op klant" : "Getekend"}</StatusBadge>;
}

/** Kaart op de dagpagina die naar het bouwdagrapport leidt. */
export function RapportKaart({ projectnummer, datum, p, uren }: { projectnummer: string; datum: Dag; p?: Montageproject; uren: Uren }) {
  const r = uren.rapporten.find((x) => x.id === rapportId(projectnummer, datum));
  const toekomst = datum > dagVan(new Date());
  return (
    <button type="button" className="mt-order bd-kaart" disabled={toekomst} onClick={() => navigate(`/monteur/rapport/${encodeURIComponent(projectnummer)}/${datum}`)}>
      <div className="mt-order-kop">
        <Icon name="file" />
        <span className="mt-order-titel">Bouwdagrapport{p ? ` · ${p.plaats}` : ""}</span>
        <RapportStatusBadge r={r} />
        {!toekomst && <Icon name="chevron-right" className="mt-chevron" />}
      </div>
      <span className="body-sm fx-muted">{toekomst ? "Invullen kan op de dag zelf." : "Uren van het team, werkzaamheden en handtekening van de klant."}</span>
    </button>
  );
}

export function BouwdagrapportPage({ pnr, projectnummer, datum, publicaties, projecten, mensen, uren }: {
  pnr: string; projectnummer: string; datum: Dag; publicaties: Publicatie[]; projecten: Map<string, Montageproject>; mensen: Map<string, Medewerker>; uren: Uren;
}) {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const p = projecten.get(projectnummer);
  const pub = publicaties.find((x) => x.id === weekSleutel(maandagVan(datum)));
  const inzet = pub?.inzet.find((i) => i.projectnummer === projectnummer && i.dagen.some((d) => d.datum === datum));
  const team = pub?.teams.find((t) => t.nummer === inzet?.team);
  const fase = inzet?.dagen.find((d) => d.datum === datum)?.fase ?? "";
  const opgeslagen = uren.rapporten.find((x) => x.id === rapportId(projectnummer, datum));
  const r = opgeslagen ?? leegRapport(projectnummer, datum, { team: team?.nummer, werkzaamheden: fase });
  const leden = (team?.leden ?? [pnr]).map((x) => ({ personeelsnummer: x, naam: naamVan(mensen.get(x)) }));
  const live = urenVoorRapport(uren.regels, leden, projectnummer, datum, uren.nu);
  const tabel = r.uren ?? live;
  const vast = vergrendeld(r);
  const monteurGetekend = !!r.monteur;
  const bewerkbaar = !monteurGetekend && datum <= dagVan(new Date());
  const missend = ontbreekt(r, live);
  const [klantNaam, setKlantNaam] = useState("");
  const [toon, setToon] = useState(false);
  const bewaar = (x: Partial<Bouwdagrapport>) => uren.bewaarRapport({ ...r, ...x, gewijzigd: new Date().toISOString() });
  const isBl = team?.bouwleider === pnr;

  return (
    <div className="mt bd">
      <div><Button variant="quiet" onClick={() => (history.length > 1 ? history.back() : navigate(`/monteur/dag/${datum}`))}><span className="mt-terug"><Icon name="chevron-right" /></span>Terug</Button></div>
      <section className="mt-blok bd-kop">
        <div className="bd-kop-rij">
          <div>
            <span className="label fx-muted">Bouwdagrapport</span>
            <h2 className="h2">{p ? `${p.plaats} (${p.land})` : projectnummer}</h2>
            <span className="body-sm"><span className="fx-code">{projectnummer}</span>{p ? ` · ${p.klant}` : ""}</span>
          </div>
          <RapportStatusBadge r={opgeslagen} />
        </div>
        <dl className="mt-dl">
          <div><dt className="label">Datum</dt><dd className="mt-hoofdletter">{datumLang(datum)}</dd></div>
          <div><dt className="label">Product</dt><dd>{p?.omschrijving ?? "–"}</dd></div>
          <div><dt className="label">Team</dt><dd>{team ? `Team ${team.nummer}${team.bouwleider ? `, bouwleider ${naamVan(mensen.get(team.bouwleider))}` : ""}` : "–"}</dd></div>
          <div><dt className="label">Fase volgens planning</dt><dd>{fase || "–"}</dd></div>
        </dl>
      </section>

      <section className="mt-blok">
        <h3 className="h3">Gewerkte uren</h3>
        <table className="bd-tabel">
          <thead><tr><th>Monteur</th><th>Van</th><th>Tot</th><th>Werk</th><th>Reis</th></tr></thead>
          <tbody>
            {tabel.map((u) => (
              <tr key={u.personeelsnummer}>
                <td>{u.naam}{u.personeelsnummer === team?.bouwleider ? <span className="mt-bl">Bouwleider</span> : null}</td>
                <td>{u.van || "–"}</td><td>{u.tot || (u.van ? "loopt" : "–")}</td>
                <td>{u.werk ? urenTekst(u.werk) : "–"}</td><td>{u.reis ? urenTekst(u.reis) : "–"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={3}>Totaal</td><td>{urenTekst(tabel.reduce((s, u) => s + u.werk, 0))}</td><td>{urenTekst(tabel.reduce((s, u) => s + u.reis, 0))}</td></tr></tfoot>
        </table>
        <p className="caption fx-muted">{r.uren ? `Vastgelegd bij het tekenen op ${stempel(r.monteur!.getekendOp)}.` : "Uit de klokregistratie van het team. Wordt vastgelegd zodra de bouwleider tekent."}</p>
      </section>

      <section className="mt-blok">
        <h3 className="h3">Werkzaamheden</h3>
        <Veld label="Uitgevoerde werkzaamheden" waarde={r.werkzaamheden} bewerkbaar={bewerkbaar} onBewaar={(v) => bewaar({ werkzaamheden: v })} placeholder="Bijv. dakmontage segment 1 t/m 12, banden gespannen" />
        <Veld label="Bijzonderheden" waarde={r.bijzonderheden} bewerkbaar={bewerkbaar} onBewaar={(v) => bewaar({ bijzonderheden: v })} placeholder="Bijv. 2 uur wachttijd door regen, klant later aanwezig" />
        <Veld label="Meerwerk (niet in de opdracht)" waarde={r.meerwerk} bewerkbaar={bewerkbaar} onBewaar={(v) => bewaar({ meerwerk: v })} placeholder="Bijv. extra doorvoer gemaakt op verzoek van de klant" />
      </section>

      <section className="mt-blok">
        <h3 className="h3">Aftekenen</h3>
        {r.monteur ? (
          <Getekend titel={`${isBl || r.monteur.personeelsnummer === team?.bouwleider ? "Bouwleider" : "Monteur"}`} h={r.monteur} />
        ) : datum > dagVan(new Date()) ? (
          <p className="body-sm fx-muted">Aftekenen kan op de dag zelf.</p>
        ) : (
          <>
            {toon && missend.length > 0 && <Alert tone="warning" title="Nog niet compleet">{missend.join(" ")}</Alert>}
            <TekenVlak label={`Handtekening ${naamVan(mensen.get(pnr))}${isBl ? " (bouwleider)" : ""}`} onTeken={(beeld) => {
              setToon(true);
              if (missend.length) return false;
              bewaar({ uren: live, monteur: { personeelsnummer: pnr, naam: naamVan(mensen.get(pnr)), beeld, getekendOp: new Date().toISOString() } });
              return true;
            }} />
          </>
        )}
        {r.monteur && !r.klant && (
          <>
            <label className="fx-field">
              <span className="fx-label">Naam klant of opdrachtgever</span>
              <input className="fx-input bd-input" value={klantNaam} onChange={(e) => setKlantNaam(e.target.value)} placeholder="Voor- en achternaam" />
            </label>
            <TekenVlak label="Handtekening klant" uit={!klantNaam.trim()} onTeken={(beeld) => {
              bewaar({ klant: { naam: klantNaam.trim(), beeld, getekendOp: new Date().toISOString() } });
              return true;
            }} />
            <Button variant="quiet" onClick={() => bewaar({ monteur: undefined, uren: undefined })}>Eigen handtekening intrekken om aan te passen</Button>
          </>
        )}
        {r.klant && <Getekend titel="Klant" h={r.klant} />}
        {vast && <p className="body-sm bd-vast"><Icon name="check-circle" />Het rapport is afgetekend en ligt vast. De administratie kan het inzien bij de controle van de urenbriefjes.</p>}
      </section>
    </div>
  );
}

function Veld({ label, waarde, bewerkbaar, onBewaar, placeholder }: { label: string; waarde: string; bewerkbaar: boolean; onBewaar(v: string): void; placeholder: string }) {
  if (!bewerkbaar) return <div className="bd-veld"><span className="label">{label}</span><p className="body">{waarde || "–"}</p></div>;
  return (
    <label className="fx-field">
      <span className="fx-label">{label}</span>
      <textarea className="fx-textarea" rows={3} defaultValue={waarde} placeholder={placeholder} onBlur={(e) => e.target.value !== waarde && onBewaar(e.target.value)} />
    </label>
  );
}

function Getekend({ titel, h }: { titel: string; h: Handtekening }) {
  return (
    <figure className="bd-getekend">
      <img src={h.beeld} alt={`Handtekening ${h.naam}`} />
      <figcaption><b>{titel}: {h.naam}</b><span className="caption fx-muted">Getekend {stempel(h.getekendOp)}</span></figcaption>
    </figure>
  );
}

/** Tekenvlak voor een handtekening met vinger, pen of muis. */
function TekenVlak({ label, uit, onTeken }: { label: string; uit?: boolean; onTeken(beeld: string): boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [leeg, setLeeg] = useState(true);
  const tekent = useRef(false);
  useEffect(() => {
    const c = ref.current!;
    const schaal = window.devicePixelRatio || 1;
    c.width = c.clientWidth * schaal;
    c.height = c.clientHeight * schaal;
    const ctx = c.getContext("2d")!;
    ctx.scale(schaal, schaal);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1b2a22";
  }, []);
  const punt = (e: React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top] as const;
  };
  const wis = () => {
    const c = ref.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setLeeg(true);
  };
  return (
    <div className="bd-teken">
      <span className="fx-label">{label}</span>
      <canvas
        ref={ref}
        className="bd-canvas"
        aria-label={`${label}: teken met je vinger of pen`}
        onPointerDown={(e) => {
          if (uit) return;
          tekent.current = true;
          (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
          const ctx = ref.current!.getContext("2d")!;
          const [x, y] = punt(e);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 0.1, y + 0.1);
          ctx.stroke();
          setLeeg(false);
        }}
        onPointerMove={(e) => {
          if (!tekent.current) return;
          const ctx = ref.current!.getContext("2d")!;
          const [x, y] = punt(e);
          ctx.lineTo(x, y);
          ctx.stroke();
        }}
        onPointerUp={() => { tekent.current = false; }}
        onPointerCancel={() => { tekent.current = false; }}
      />
      {uit && <span className="caption fx-muted">Vul eerst de naam in.</span>}
      <div className="mt-knoppen">
        <Button variant="primary" icon="check" disabled={leeg || uit} onClick={() => { if (onTeken(ref.current!.toDataURL("image/png"))) wis(); }}>Tekenen</Button>
        <Button variant="quiet" disabled={leeg} onClick={wis}>Wissen</Button>
      </div>
    </div>
  );
}
