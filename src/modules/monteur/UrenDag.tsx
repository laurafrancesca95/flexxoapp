// Uren van één dag: live klokken (alleen vandaag), achteraf invullen (eerdere dagen van deze week)
// en extra werk buiten de planning. Plus opmerkingen met tijdstempel per order.
import { useState } from "react";
import { Button, Icon, StatusBadge } from "../../brand";
import type { Montageproject } from "../../core/data/exports";
import { dagVan, naarDate, type Dag, type Inzet } from "../montageplanning/model";
import { VERVOER, type Vervoer } from "../montageplanning/reis";
import {
  WERKPLAATS, duurMin, fouten, kanInvullen, kanKlokken, lopendeKlok, loopt, nieuweRegel, nieuwId, startKlok, stopKlok, totaal, urenTekst,
  type Opmerking, type Uurregel, type UurSoort,
} from "./uren";
import type { Uren } from "./useUren";

const datumKort = (d: Dag) => naarDate(d).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" });
export const projectNaam = (nr: string, p?: Montageproject) => (nr === WERKPLAATS ? "Werkplaats" : p ? `${p.plaats} (${p.land})` : nr);

export interface DagOrder { i: Inzet; p?: Montageproject }

export function UrenDag({ pnr, datum, orders, uren, projecten, titel, opSlot = false, viaBriefje = false }: {
  pnr: string; datum: Dag; orders: DagOrder[]; uren: Uren; projecten: Map<string, Montageproject>; titel?: string;
  /** Het weekurenbriefje is ingediend of verwerkt. */
  opSlot?: boolean;
  /** Getoond op het weekurenbriefje: ook eerdere weken aanvullen. */
  viaBriefje?: boolean;
}) {
  const { nu } = uren;
  const regels = uren.regels.filter((r) => r.personeelsnummer === pnr && r.datum === datum).sort((a, b) => a.van.localeCompare(b.van));
  const klok = kanKlokken(datum, nu) && !opSlot;
  const invullen = kanInvullen(datum, nu, opSlot, viaBriefje);
  const lopend = lopendeKlok(uren.regels, pnr);
  const t = totaal(regels, nu);
  const [form, setForm] = useState<Uurregel | null>(null);
  const toekomst = datum > dagVan(nu);

  const start = (projectnummer: string, soort: UurSoort) => uren.bewaar(startKlok(uren.regels, { personeelsnummer: pnr, projectnummer, soort }, nu));
  const nieuw = (extra: boolean) => setForm(nieuweRegel({ personeelsnummer: pnr, datum, projectnummer: extra ? "" : orders[0]?.i.projectnummer ?? WERKPLAATS, soort: "werk", extra }, nu));

  return (
    <section className="mt-blok mt-uren" aria-label={`Uren ${datumKort(datum)}`}>
      <div className="mt-uren-kop">
        <h3 className="h3">{titel ?? `Uren ${datumKort(datum)}`}</h3>
        {regels.length > 0 && <span className="mt-uren-totaal"><b>{urenTekst(t.werk)}</b> werk{t.reis ? <> · <b>{urenTekst(t.reis)}</b> reis</> : null}</span>}
      </div>

      {lopend && (lopend.datum === datum || klok) && (
        <div className="mt-klok-loopt" role="status">
          <span className="mt-puls" aria-hidden />
          <div>
            <b>Klok loopt: {lopend.soort} · {projectNaam(lopend.projectnummer, projecten.get(lopend.projectnummer))}</b>
            <span className="body-sm">Sinds {lopend.van}{lopend.datum !== datum ? ` (${datumKort(lopend.datum)})` : ""} · {urenTekst(duurMin(lopend, nu))}</span>
          </div>
          <Button variant="primary" onClick={() => uren.bewaar(stopKlok(lopend, nu))}>Stop</Button>
        </div>
      )}

      {klok && orders.length > 0 && (
        <ul className="mt-klokorders">
          {orders.map(({ i, p }) => {
            const hier = lopend?.projectnummer === i.projectnummer ? lopend.soort : null;
            return (
              <li key={i.id}>
                <span className="mt-klokorder-naam"><b>{projectNaam(i.projectnummer, p)}</b> <span className="fx-code">{i.projectnummer}</span></span>
                <div className="mt-knoppen">
                  <Button variant={hier === "werk" ? "secondary" : "primary"} icon="clock" disabled={hier === "werk"} onClick={() => start(i.projectnummer, "werk")}>{hier === "werk" ? "Werk loopt" : "Start werk"}</Button>
                  <Button variant="secondary" icon="truck" disabled={hier === "reis"} onClick={() => start(i.projectnummer, "reis")}>{hier === "reis" ? "Reis loopt" : "Start reis"}</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {regels.length > 0 ? (
        <ul className="mt-regels">
          {regels.map((r) => (
            <li key={r.id} className={`is-${r.soort} ${loopt(r) ? "is-loopt" : ""}`}>
              <span className="mt-regel-tijd">{r.van}–{r.tot || "nu"}</span>
              <span className="mt-regel-wat">
                <b>{r.soort === "werk" ? "Werk" : `Reis${r.vervoer ? ` (${r.vervoer.toLowerCase()})` : ""}`}</b> · {projectNaam(r.projectnummer, projecten.get(r.projectnummer))}
                {r.extra && <span className="mt-extra">Extra</span>}
                {r.omschrijving && <span className="body-sm fx-muted mt-regel-oms">{r.omschrijving}</span>}
              </span>
              <span className="mt-regel-duur">{urenTekst(duurMin(r, nu))}</span>
              {invullen && !loopt(r) && <button type="button" className="mt-regel-edit" onClick={() => setForm(r)} aria-label="Aanpassen">Aanpassen</button>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="body-sm fx-muted mt-geen">
          {toekomst ? "Uren klokken kan op de dag zelf. Een opmerking maken kan wel al." : invullen ? "Nog geen uren op deze dag." : "Geen uren geregistreerd."}
        </p>
      )}

      {invullen && !form && (
        <div className="mt-knoppen">
          <Button variant="secondary" icon="plus" onClick={() => nieuw(false)}>{klok ? "Uren invullen" : "Uren aanvullen"}</Button>
          <Button variant="quiet" icon="plus" onClick={() => nieuw(true)}>Extra werk buiten planning</Button>
        </div>
      )}
      {opSlot ? <p className="caption fx-muted">Het urenbriefje van deze week is ingediend. Aanpassen kan niet meer.</p>
        : !invullen && !toekomst && <p className="caption fx-muted">Deze dag valt in een eerdere week. Ontbrekende uren vul je aan op je weekurenbriefje.</p>}

      {form && <RegelForm regel={form} orders={orders} alle={uren.regels} onAnnuleer={() => setForm(null)}
        onBewaar={async (r) => { await uren.bewaar({ ...r, gewijzigd: new Date().toISOString() }); setForm(null); }}
        onVerwijder={uren.regels.some((x) => x.id === form.id) ? async () => { await uren.verwijder(form.id); setForm(null); } : undefined} />}
    </section>
  );
}


function RegelForm({ regel, orders, alle, onBewaar, onAnnuleer, onVerwijder }: {
  regel: Uurregel; orders: DagOrder[]; alle: Uurregel[]; onBewaar(r: Uurregel): void; onAnnuleer(): void; onVerwijder?: () => void;
}) {
  const [r, setR] = useState(regel);
  const [getoond, setGetoond] = useState(false);
  const zet = (x: Partial<Uurregel>) => setR({ ...r, ...x });
  const gepland = orders.map((o) => o.i.projectnummer);
  const ander = !!r.projectnummer && r.projectnummer !== WERKPLAATS && !gepland.includes(r.projectnummer);
  const [vrij, setVrij] = useState(regel.extra && !gepland.includes(regel.projectnummer) && regel.projectnummer !== WERKPLAATS);
  const f = fouten(r, alle);
  const opslaan = () => {
    setGetoond(true);
    if (f.length) return;
    onBewaar({ ...r, extra: r.extra || ander || r.projectnummer === WERKPLAATS && gepland.length > 0 });
  };
  return (
    <div className="mt-form" role="group" aria-label={r.extra ? "Extra werk" : "Uren invullen"}>
      <div className="mt-form-kop">
        <b>{regel.van ? "Uren aanpassen" : r.extra ? "Extra werk buiten de planning" : "Uren invullen"}</b>
        {regel.bron === "klok" && <StatusBadge tone="neutral">Geklokt</StatusBadge>}
      </div>
      <div className="mt-form-velden">
        <label className="fx-field mt-vol"><span className="fx-label">Order</span>
          <select className="fx-select" value={vrij ? "__ander" : r.projectnummer} onChange={(e) => {
            if (e.target.value === "__ander") { setVrij(true); zet({ projectnummer: "" }); } else { setVrij(false); zet({ projectnummer: e.target.value }); }
          }}>
            {!r.projectnummer && !vrij && <option value="">Kies…</option>}
            {orders.map(({ i, p }) => <option key={i.id} value={i.projectnummer}>{projectNaam(i.projectnummer, p)} · {i.projectnummer}</option>)}
            <option value={WERKPLAATS}>Werkplaats</option>
            <option value="__ander">Ander project (nummer invullen)</option>
          </select>
        </label>
        {vrij && (
          <label className="fx-field mt-vol"><span className="fx-label">Projectnummer</span>
            <input className="fx-input" value={r.projectnummer} placeholder="Bijv. PRJ-0412" onChange={(e) => zet({ projectnummer: e.target.value.trim().toUpperCase() })} />
          </label>
        )}
        <div className="fx-field mt-vol"><span className="fx-label">Soort</span>
          <div className="mt-segment" role="radiogroup" aria-label="Soort">
            {(["werk", "reis"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={r.soort === s} className={r.soort === s ? "is-aan" : ""} onClick={() => zet({ soort: s })}>
                <Icon name={s === "werk" ? "wrench" : "truck"} />{s === "werk" ? "Werk" : "Reis"}
              </button>
            ))}
          </div>
        </div>
        <label className="fx-field"><span className="fx-label">Van</span>
          <input className="fx-input" type="time" step={900} value={r.van} onChange={(e) => zet({ van: e.target.value })} />
        </label>
        <label className="fx-field"><span className="fx-label">Tot</span>
          <input className="fx-input" type="time" step={900} value={r.tot} onChange={(e) => zet({ tot: e.target.value })} />
        </label>
        {r.soort === "reis" && (
          <>
            <label className="fx-field"><span className="fx-label">Vervoer</span>
              <select className="fx-select" value={r.vervoer ?? "Bus"} onChange={(e) => zet({ vervoer: e.target.value as Vervoer })}>
                {VERVOER.map((v) => <option key={v}>{v}</option>)}
              </select>
            </label>
            <label className="mt-check"><input type="checkbox" checked={!!r.chauffeur} onChange={(e) => zet({ chauffeur: e.target.checked })} /> Ik was chauffeur</label>
          </>
        )}
        <label className="fx-field mt-vol"><span className="fx-label">Wat heb je gedaan?</span>
          <input className="fx-input" value={r.omschrijving} placeholder={r.soort === "reis" ? "Bijv. werkplaats → bouwplaats" : "Bijv. netmontage, materiaal ophalen"} onChange={(e) => zet({ omschrijving: e.target.value })} />
        </label>
      </div>
      {getoond && f.length > 0 && <ul className="mt-fouten" role="alert">{f.map((x) => <li key={x}><Icon name="alert" />{x}</li>)}</ul>}
      <div className="mt-knoppen">
        <Button variant="primary" icon="check" onClick={opslaan}>Opslaan</Button>
        <Button variant="secondary" onClick={onAnnuleer}>Annuleren</Button>
        {onVerwijder && <Button variant="quiet" onClick={onVerwijder}>Verwijderen</Button>}
      </div>
    </div>
  );
}

// ---- Opmerkingen met tijdstempel ----------------------------------------------------------
const stempel = (iso: string) => new Date(iso).toLocaleString("nl-NL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Opmerkingen({ projectnummer, datum, pnr, naam, uren, titel = "Opmerkingen" }: {
  projectnummer: string; datum?: Dag; pnr: string; naam: string; uren: Uren; titel?: string;
}) {
  const [tekst, setTekst] = useState("");
  const lijst = uren.opmerkingen
    .filter((o) => o.projectnummer === projectnummer && (!datum || o.datum === datum))
    .sort((a, b) => b.gemaakt.localeCompare(a.gemaakt));
  const plaats = async () => {
    if (!tekst.trim()) return;
    const o: Opmerking = { id: nieuwId("o"), personeelsnummer: pnr, naam, projectnummer, datum: datum ?? dagVan(new Date()), tekst: tekst.trim(), gemaakt: new Date().toISOString() };
    await uren.opmerk(o);
    setTekst("");
  };
  return (
    <div className="mt-opm">
      <span className="label">{titel}</span>
      {lijst.length > 0 && (
        <ul className="mt-opm-lijst">
          {lijst.map((o) => (
            <li key={o.id}>
              <span className="caption fx-muted">{o.naam} · {stempel(o.gemaakt)}{!datum ? ` · over ${datumKort(o.datum)}` : ""}</span>
              <span className="body">{o.tekst}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-opm-nieuw">
        <textarea className="fx-textarea" rows={2} value={tekst} placeholder="Bijv. klant later aanwezig, materiaal beschadigd" aria-label="Nieuwe opmerking" onChange={(e) => setTekst(e.target.value)} />
        <Button variant="secondary" icon="send" disabled={!tekst.trim()} onClick={plaats}>Plaatsen</Button>
      </div>
    </div>
  );
}
