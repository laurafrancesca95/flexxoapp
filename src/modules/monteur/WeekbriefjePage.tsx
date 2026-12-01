// Weekurenbriefje van de monteur: alle geklokte en ingevulde uren van de week op één plek,
// ontbrekende dagen aanvullen, hotel en privé-km per dag, en indienen bij de administratie.
import { useState } from "react";
import { Alert, Button, Icon, StatusBadge } from "../../brand";
import { href, navigate } from "../../app/router";
import type { Medewerker, Montageproject } from "../../core/data/exports";
import { dagVan, isWeekend, isoWeek, maandagVan, naarDate, plusDagen, weekSleutel, type Dag } from "../montageplanning/model";
import { weekVanMonteur, type Publicatie } from "../montageplanning/publicatie";
import { urenTekst } from "./uren";
import type { Uren } from "./useUren";
import { UrenDag } from "./UrenDag";
import {
  STARTPUNT, STATUS_LABEL, STATUS_TONE, briefjeId, indienControle, maandagVanWeek, metStap, nieuwBriefje, opSlot, overzicht, totalen,
  type BriefjeDag, type Weekbriefje,
} from "./weekbriefje";

const datumLang = (d: Dag) => naarDate(d).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" });
const datumKort = (d: Dag) => naarDate(d).toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
const stempel = (iso: string) => new Date(iso).toLocaleString("nl-NL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const naamVan = (m?: Medewerker) => (m ? `${m.voornaam} ${m.achternaam}` : "Onbekend");

/** Het briefje zoals het is opgeslagen, of een nieuw concept uit de planning. */
export function briefjeVan(uren: Uren, publicaties: Publicatie[], pnr: string, maandag: Dag) {
  const week = weekSleutel(maandag);
  return uren.briefjes.find((b) => b.id === briefjeId(week, pnr)) ?? nieuwBriefje(publicaties.find((p) => p.id === week), pnr, week, maandag);
}

/** Kaart in Mijn week: status van het briefje en wat er nog moet. */
export function WeekbriefjeKaart({ pnr, maandag, publicaties, uren, vorige }: { pnr: string; maandag: Dag; publicaties: Publicatie[]; uren: Uren; vorige?: boolean }) {
  const b = briefjeVan(uren, publicaties, pnr, maandag);
  const pub = publicaties.find((p) => p.id === b.week);
  const dagen = overzicht(b, uren.regels, pub, uren.nu);
  const t = totalen(dagen);
  const missend = dagen.filter((d) => d.ontbreekt).length;
  if (vorige && (opSlot(b) || (!t.werk && !t.reis && !missend))) return null;
  return (
    <a className={`mt-order wb-kaart ${vorige ? "is-vorige" : ""}`} href={href(`/monteur/uren/${b.week}`)}>
      <div className="mt-order-kop">
        <Icon name="clock" />
        <span className="mt-order-titel">{vorige ? `Urenbriefje week ${isoWeek(maandag).week} nog indienen` : `Urenbriefje week ${isoWeek(maandag).week}`}</span>
        <StatusBadge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</StatusBadge>
        <Icon name="chevron-right" className="mt-chevron" />
      </div>
      <span className="body-sm">
        <b>{urenTekst(t.werk)}</b> werk · <b>{urenTekst(t.reis)}</b> reis
        {missend > 0 && !opSlot(b) && <span className="wb-missend"> · {missend === 1 ? "1 dag" : `${missend} dagen`} nog aanvullen</span>}
      </span>
      {b.status === "teruggestuurd" && <span className="body-sm wb-terug"><Icon name="alert" />Teruggestuurd door de administratie: {b.historie[b.historie.length - 1]?.opmerking}</span>}
    </a>
  );
}

export function WeekbriefjePage({ path, pnr, publicaties, projecten, mensen, uren }: {
  path: string; pnr: string; publicaties: Publicatie[]; projecten: Map<string, Montageproject>; mensen: Map<string, Medewerker>; uren: Uren;
}) {
  const maandag = maandagVanWeek(path.split("/uren/")[1] ?? "") ?? maandagVan(dagVan(new Date()));
  const week = weekSleutel(maandag);
  const pub = publicaties.find((p) => p.id === week);
  const b = briefjeVan(uren, publicaties, pnr, maandag);
  const [toon, setToon] = useState(false);
  const [bevestig, setBevestig] = useState(false);
  const slot = opSlot(b);
  const dagen = overzicht(b, uren.regels, pub, uren.nu);
  const t = totalen(dagen);
  const { fout, waarschuwing } = indienControle(b, uren.regels, pub, uren.nu);
  const mijn = weekVanMonteur(pub, pnr);
  const { week: kw } = isoWeek(maandag);
  const ga = (m: Dag) => navigate(`/monteur/uren/${weekSleutel(m)}`);
  const naam = naamVan(mensen.get(pnr));
  const bewaar = (x: Partial<Weekbriefje>) => uren.bewaarBriefje({ ...b, ...x });
  const zetDag = (d: Dag, x: Partial<BriefjeDag>) => bewaar({ dagen: b.dagen.map((y) => (y.datum === d ? { ...y, ...x } : y)) });
  const laatste = b.historie[b.historie.length - 1];

  const indienen = () => {
    setToon(true);
    if (fout.length) return;
    if (waarschuwing.length && !bevestig) { setBevestig(true); return; }
    uren.bewaarBriefje(metStap(b, "ingediend", naam));
    setBevestig(false);
    window.scrollTo(0, 0);
  };

  return (
    <div className="mt wb">
      <div><Button variant="quiet" onClick={() => navigate("/monteur")}><span className="mt-terug"><Icon name="chevron-right" /></span>Terug naar mijn week</Button></div>

      <div className="mt-weekkop">
        <span className="mt-prev"><Button variant="secondary" icon="chevron-right" label="Vorige week" onClick={() => ga(plusDagen(maandag, -7))} /></span>
        <div className="mt-weektitel">
          <span className="h2">Urenbriefje week {kw}</span>
          <span className="body-sm fx-muted">{datumKort(maandag)} t/m {datumKort(plusDagen(maandag, 6))}</span>
        </div>
        <Button variant="secondary" icon="chevron-right" label="Volgende week" onClick={() => ga(plusDagen(maandag, 7))} />
      </div>

      <section className="mt-blok">
        <div className="wb-kop">
          <div>
            <span className="label fx-muted">Naam</span>
            <div className="h3">{naam}{b.team ? ` · Team ${b.team}` : ""}{b.bouwleider ? " · bouwleider" : ""}</div>
          </div>
          <StatusBadge tone={STATUS_TONE[b.status]}>{STATUS_LABEL[b.status]}</StatusBadge>
        </div>
        <div className="wb-kop">
          <label className="fx-field">
            <span className="fx-label">Startpunt van de week</span>
            <select className="fx-select wb-select" disabled={slot} value={b.startpunt} onChange={(e) => bewaar({ startpunt: e.target.value as Weekbriefje["startpunt"] })}>
              {STARTPUNT.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <div className="wb-totaal"><span className="label fx-muted">Werk</span><b>{urenTekst(t.werk)}</b></div>
          <div className="wb-totaal"><span className="label fx-muted">Reis</span><b>{urenTekst(t.reis)}</b></div>
          <div className="wb-totaal"><span className="label fx-muted">Hotelnachten</span><b>{b.dagen.filter((d) => d.hotel).length}</b></div>
        </div>
        {b.status === "concept" && <p className="body-sm ub-uitleg"><Icon name="info" /><span>Dit briefje is gevormd uit je geklokte en ingevulde uren. Vul aan wat ontbreekt, controleer hotel en privé-km, en dien het in bij de administratie.</span></p>}
        {b.status === "teruggestuurd" && laatste && <Alert tone="warning" title={`Teruggestuurd door ${laatste.door}`}>{laatste.opmerking || "Pas het briefje aan en dien het opnieuw in."}</Alert>}
        {b.status === "ingediend" && <Alert tone="info" title="Ingediend bij de administratie">Ingediend op {stempel(laatste?.op ?? "")}. Je kunt niets meer aanpassen, tenzij de administratie het terugstuurt.</Alert>}
        {b.status === "goedgekeurd" && <Alert tone="success" title="Goedgekeurd">Goedgekeurd door {laatste?.door} op {stempel(laatste?.op ?? "")}.</Alert>}
        {b.status === "verwerkt" && <Alert tone="success" title="Verwerkt">De uren zijn verwerkt in Bemet.</Alert>}
        {!pub && <Alert tone="info" title="Geen gepubliceerde planning voor deze week">Je kunt je uren wel zelf invullen.</Alert>}
      </section>

      {dagen.map((d) => {
        const orders = (mijn?.inzet ?? []).filter((i) => i.dagen.some((x) => x.datum === d.datum)).map((i) => ({ i, p: projecten.get(i.projectnummer) }));
        const info = b.dagen.find((x) => x.datum === d.datum)!;
        const leeg = !d.gepland.length && !d.regels.length && !info.opmerking && !info.hotel && !info.priveKm;
        if (leeg && isWeekend(d.datum)) return null;
        return (
          <section key={d.datum} className={`wb-dag ${d.ontbreekt && !slot ? "is-missend" : ""} ${isWeekend(d.datum) ? "is-weekend" : ""}`}>
            <div className="wb-dagkop">
              <b className="mt-hoofdletter">{datumLang(d.datum)}</b>
              <span className="body-sm fx-muted">{d.gepland.length ? d.gepland.map((nr) => projecten.get(nr)?.plaats ?? nr).join(", ") : "Niets gepland"}</span>
              {d.ontbreekt && !slot && <span className="wb-missend"><Icon name="alert" />Nog geen uren</span>}
            </div>
            <UrenDag pnr={pnr} datum={d.datum} orders={orders} uren={uren} projecten={projecten} titel="Uren" opSlot={slot} viaBriefje />
            <div className="wb-dagvoet">
              <label className="mt-check"><input type="checkbox" disabled={slot} checked={info.hotel} onChange={(e) => zetDag(d.datum, { hotel: e.target.checked })} /> Overnachting in hotel</label>
              <label className="wb-km">Privé-km <input className="fx-input" type="number" min={0} disabled={slot} value={info.priveKm || ""} onChange={(e) => zetDag(d.datum, { priveKm: Math.max(0, Number(e.target.value)) })} /></label>
              <input className="fx-input wb-opm" disabled={slot} defaultValue={info.opmerking} placeholder="Opmerking bij deze dag (bijv. ziek, vrij, wachttijd)" aria-label={`Opmerking ${datumLang(d.datum)}`}
                onBlur={(e) => e.target.value !== info.opmerking && zetDag(d.datum, { opmerking: e.target.value })} />
            </div>
          </section>
        );
      })}

      {b.historie.length > 0 && (
        <section className="mt-blok">
          <h3 className="h3">Verloop</h3>
          <ol className="wb-historie">
            {b.historie.map((h, k) => <li key={k}><StatusBadge tone={STATUS_TONE[h.status]}>{STATUS_LABEL[h.status]}</StatusBadge> {h.door} · {stempel(h.op)}{h.opmerking ? ` · "${h.opmerking}"` : ""}</li>)}
          </ol>
        </section>
      )}

      {!slot && b.status !== "verwerkt" && (
        <div className="ub-acties">
          <div className="wb-acties-tekst">
            {toon && fout.length > 0 ? (
              <ul className="mt-fouten" role="alert">{fout.map((f) => <li key={f}><Icon name="alert" />{f}</li>)}</ul>
            ) : bevestig ? (
              <ul className="wb-waarschuwing" role="alert">{waarschuwing.map((w) => <li key={w}><Icon name="info" />{w}</li>)}</ul>
            ) : (
              <span className="body-sm fx-muted">Na indienen gaat het briefje naar de administratie ter controle.</span>
            )}
          </div>
          <Button variant="primary" icon="send" onClick={indienen}>{bevestig ? "Toch indienen" : b.status === "teruggestuurd" ? "Opnieuw indienen" : "Indienen bij administratie"}</Button>
        </div>
      )}
    </div>
  );
}
