// Reis en verblijf in het zijpaneel van een inzet, plus de chips op het bord.
import { useRef, useState } from "react";
import { Button, Icon } from "../../brand";
import { useSession } from "../../app/session";
import { BIJLAGE_TYPES, bewaarBijlage, grootteTekst, openBijlage, verwijderBijlage } from "../../core/bijlagen";
import type { Medewerker, Montageproject } from "../../core/data/exports";
import { naarDate, type Dag, type Inzet } from "./model";
import {
  REISSOORT, VERVOER, eigenVervoer, nachten, nieuwHotel, nieuweReis, reisOpen, reisRond, standaardReis, verblijfVan, vervoerVoorstel,
  type BijlageRef, type Hotel, type Reis, type Reissoort, type Vervoer,
} from "./reis";
import { HotelIcoon, VervoerIcoon } from "./ReisIcoon";

const datumLang = (d: Dag) => naarDate(d).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" });
const nachtenTekst = (n: number) => `${n} ${n === 1 ? "nacht" : "nachten"}`;

// ---- Chips op het bord ------------------------------------------------------------------
export function ReisChip({ r }: { r: Reis }) {
  const ok = reisRond(r);
  const status = r.geboekt ? "geboekt" : eigenVervoer(r.vervoer) ? "eigen vervoer" : "nog niet geboekt";
  return (
    <span className={`mp-eq mp-reischip ${ok ? "is-ok" : "is-open"}`} title={`${r.soort} ${r.vervoer.toLowerCase()}, ${status}`}>
      <VervoerIcoon vervoer={r.vervoer} />
      {r.vervoer}{r.vertrek ? ` ${r.vertrek}` : ""}
      <span className="mp-sr">, {r.soort.toLowerCase()}, {status}</span>
    </span>
  );
}

export function HotelChip({ h }: { h: Hotel }) {
  const n = nachten(h).length;
  return (
    <span className={`mp-eq mp-reischip ${h.geboekt ? "is-ok" : "is-open"}`} title={h.geboekt ? "Hotel geboekt" : "Hotel nog niet geboekt"}>
      <HotelIcoon />
      {h.naam || "Hotel"} · {nachtenTekst(n)}
      <span className="mp-sr">{h.geboekt ? ", geboekt" : ", nog niet geboekt"}</span>
    </span>
  );
}

// ---- Bijlagen ---------------------------------------------------------------------------
function Bijlagen({ lijst, onChange }: { lijst: BijlageRef[]; onChange(l: BijlageRef[]): void }) {
  const { user } = useSession();
  const input = useRef<HTMLInputElement>(null);
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);
  const kies = async (files: FileList | null) => {
    if (!files?.length) return;
    setFout(null);
    setBezig(true);
    const nieuw: BijlageRef[] = [];
    for (const f of Array.from(files)) {
      try {
        nieuw.push(await bewaarBijlage(f, user?.name));
      } catch (e) {
        setFout(e instanceof Error ? e.message : "Uploaden is mislukt.");
      }
    }
    setBezig(false);
    if (nieuw.length) onChange([...lijst, ...nieuw]);
    if (input.current) input.current.value = "";
  };
  return (
    <div className="mp-bijlagen">
      {lijst.map((b) => (
        <span key={b.id} className="mp-bijlage">
          <button type="button" className="mp-bijlage-open" onClick={() => openBijlage(b.id)} title="Openen">
            <Icon name="file" />{b.naam} <span className="fx-muted">({grootteTekst(b.grootte)})</span>
          </button>
          <button type="button" className="mp-x" aria-label={`${b.naam} verwijderen`} onClick={async () => { await verwijderBijlage(b.id); onChange(lijst.filter((x) => x.id !== b.id)); }}>×</button>
        </span>
      ))}
      <input ref={input} type="file" accept={BIJLAGE_TYPES} multiple hidden onChange={(e) => kies(e.target.files)} />
      <Button size="sm" variant="quiet" icon="plus" disabled={bezig} onClick={() => input.current?.click()}>{bezig ? "Bezig…" : "Boekingsbevestiging"}</Button>
      {fout && <span className="mp-bijlage-fout" role="alert"><Icon name="alert" />{fout}</span>}
    </div>
  );
}

// ---- Wie reist mee ----------------------------------------------------------------------
function Wie({ gekozen, leden, mensen, onChange }: { gekozen: string[]; leden: string[]; mensen: Map<string, Medewerker>; onChange(l: string[]): void }) {
  if (!leden.length) return null;
  const heel = !gekozen.length;
  return (
    <div className="mp-wie" role="group" aria-label="Wie">
      <button type="button" className={`mp-wie-knop ${heel ? "is-aan" : ""}`} aria-pressed={heel} onClick={() => onChange([])}>Hele team</button>
      {leden.map((pnr) => {
        const aan = gekozen.includes(pnr);
        return (
          <button
            key={pnr}
            type="button"
            className={`mp-wie-knop ${aan ? "is-aan" : ""}`}
            aria-pressed={aan}
            onClick={() => {
              const n = aan ? gekozen.filter((x) => x !== pnr) : [...gekozen, pnr];
              onChange(n.length === leden.length ? [] : n);
            }}
          >
            {mensen.get(pnr)?.voornaam ?? pnr}
          </button>
        );
      })}
    </div>
  );
}

function Geboekt({ aan, eigen, onChange }: { aan: boolean; eigen?: boolean; onChange(v: boolean): void }) {
  if (eigen) return <span className="mp-bevestig is-ok is-vast"><Icon name="check-circle" />Eigen vervoer</span>;
  return (
    <button type="button" className={`mp-bevestig ${aan ? "is-ok" : ""}`} aria-pressed={aan} onClick={() => onChange(!aan)}>
      <Icon name={aan ? "check-circle" : "clock"} />{aan ? "Geboekt" : "Nog niet geboekt"}
    </button>
  );
}

// ---- Sectie in het zijpaneel ------------------------------------------------------------
export function ReisPaneelSectie({ inzet: i, project: p, leden, mensen, bewaar: opslaan }: {
  inzet: Inzet; project?: Montageproject; leden: string[]; mensen: Map<string, Medewerker>; bewaar(x: Partial<Inzet>): void;
}) {
  const verblijf = verblijfVan(i, p);
  const bewaar = (x: Partial<Inzet>) => opslaan({ ...x, reisAangepast: true });
  const reizen = i.reizen ?? [];
  const hotels = i.hotels ?? [];
  const eerste = i.dagen[0].datum;
  const laatste = i.dagen[i.dagen.length - 1].datum;
  const zetReis = (id: string, x: Partial<Reis>) => bewaar({ verblijf, reizen: reizen.map((r) => (r.id === id ? { ...r, ...x } : r)) });
  const zetHotel = (id: string, x: Partial<Hotel>) => bewaar({ verblijf, hotels: hotels.map((h) => (h.id === id ? { ...h, ...x } : h)) });
  const open = reisOpen({ ...i, verblijf });

  const kiesVerblijf = (v: typeof verblijf) => {
    if (v === "Hotel" && !reizen.length && !hotels.length) opslaan({ ...standaardReis(p, i.dagen, "Hotel"), reisAangepast: false });
    else opslaan({ verblijf: v });
  };

  return (
    <section className="mp-sectie mp-reis">
      <div className="mp-sectie-kop">
        <h3 className="h3">Reis en verblijf</h3>
        {open.length > 0 ? <span className="mp-eq is-open"><Icon name="clock" />{open.join(" · ")}</span> : verblijf === "Hotel" && <span className="mp-eq is-ok"><Icon name="check-circle" />Alles geregeld</span>}
      </div>
      <div className="mp-segment" role="radiogroup" aria-label="Verblijf">
        <button type="button" role="radio" aria-checked={verblijf === "Thuis"} className={verblijf === "Thuis" ? "is-aan" : ""} onClick={() => kiesVerblijf("Thuis")}>
          <Icon name="home" />Elke dag heen en weer
        </button>
        <button type="button" role="radio" aria-checked={verblijf === "Hotel"} className={verblijf === "Hotel" ? "is-aan" : ""} onClick={() => kiesVerblijf("Hotel")}>
          <HotelIcoon />Overnachten in hotel
        </button>
      </div>
      {verblijf === "Thuis" && <p className="caption fx-muted">Het team rijdt elke dag vanaf huis of de werkplaats heen en weer. Er is geen hotel nodig.</p>}

      {reizen.map((r) => (
        <div key={r.id} className={`mp-reiskaart ${reisRond(r) ? "is-ok" : "is-open"}`}>
          <div className="mp-reiskaart-kop">
            <VervoerIcoon vervoer={r.vervoer} />
            <select className="fx-select" aria-label="Soort reis" value={r.soort} onChange={(e) => zetReis(r.id, { soort: e.target.value as Reissoort })}>
              {REISSOORT.map((x) => <option key={x}>{x}</option>)}
            </select>
            <input className="fx-input" type="date" aria-label="Datum" value={r.datum} onChange={(e) => e.target.value && zetReis(r.id, { datum: e.target.value })} />
            <button type="button" className="mp-x" aria-label="Reis verwijderen" onClick={() => bewaar({ verblijf, reizen: reizen.filter((x) => x.id !== r.id) })}>×</button>
          </div>
          <div className="mp-reisvelden">
            <label className="fx-field"><span className="fx-label">Vervoer</span>
              <select className="fx-select" value={r.vervoer} onChange={(e) => zetReis(r.id, { vervoer: e.target.value as Vervoer })}>
                {VERVOER.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label className="fx-field"><span className="fx-label">Vertrek</span>
              <input className="fx-input" type="time" step={300} value={r.vertrek} onChange={(e) => zetReis(r.id, { vertrek: e.target.value })} />
            </label>
            <label className="fx-field"><span className="fx-label">Aankomst</span>
              <input className="fx-input" type="time" step={300} value={r.aankomst} onChange={(e) => zetReis(r.id, { aankomst: e.target.value })} />
            </label>
            <label className="fx-field mp-reis-breed"><span className="fx-label">Route</span>
              <input className="fx-input" defaultValue={r.route} placeholder="Bijv. werkplaats → luchthaven → project" onBlur={(e) => e.target.value !== r.route && zetReis(r.id, { route: e.target.value })} />
            </label>
            <label className="fx-field mp-reis-breed"><span className="fx-label">Details</span>
              <input className="fx-input" defaultValue={r.details} placeholder={eigenVervoer(r.vervoer) ? "Bijv. bus 2, chauffeur" : "Vluchtnummer, boekingsnummer"} onBlur={(e) => e.target.value !== r.details && zetReis(r.id, { details: e.target.value })} />
            </label>
          </div>
          <Wie gekozen={r.monteurs} leden={leden} mensen={mensen} onChange={(m) => zetReis(r.id, { monteurs: m })} />
          <div className="mp-reiskaart-voet">
            <Geboekt aan={r.geboekt} eigen={eigenVervoer(r.vervoer) && !r.geboekt} onChange={(v) => zetReis(r.id, { geboekt: v })} />
            <Bijlagen lijst={r.bijlagen} onChange={(b) => zetReis(r.id, { bijlagen: b, geboekt: r.geboekt || b.length > r.bijlagen.length })} />
          </div>
        </div>
      ))}

      {verblijf === "Hotel" && hotels.map((h) => {
        const n = nachten(h).length;
        return (
          <div key={h.id} className={`mp-reiskaart ${h.geboekt ? "is-ok" : "is-open"}`}>
            <div className="mp-reiskaart-kop">
              <HotelIcoon />
              <input className="fx-input mp-hotelnaam" aria-label="Naam hotel" defaultValue={h.naam} placeholder="Naam hotel" onBlur={(e) => e.target.value !== h.naam && zetHotel(h.id, { naam: e.target.value })} />
              <button type="button" className="mp-x" aria-label="Hotel verwijderen" onClick={() => bewaar({ verblijf, hotels: hotels.filter((x) => x.id !== h.id) })}>×</button>
            </div>
            <div className="mp-reisvelden">
              <label className="fx-field"><span className="fx-label">Eerste nacht</span>
                <input className="fx-input" type="date" value={h.vanaf} onChange={(e) => e.target.value && zetHotel(h.id, { vanaf: e.target.value })} />
              </label>
              <label className="fx-field"><span className="fx-label">Vertrek</span>
                <input className="fx-input" type="date" value={h.tot} min={h.vanaf} onChange={(e) => e.target.value && zetHotel(h.id, { tot: e.target.value })} />
              </label>
              <div className="fx-field"><span className="fx-label">Nachten</span><b className="mp-nachten">{n}</b></div>
              <label className="fx-field mp-reis-breed"><span className="fx-label">Adres</span>
                <input className="fx-input" defaultValue={h.adres} placeholder="Straat, plaats" onBlur={(e) => e.target.value !== h.adres && zetHotel(h.id, { adres: e.target.value })} />
              </label>
            </div>
            <Wie gekozen={h.monteurs} leden={leden} mensen={mensen} onChange={(m) => zetHotel(h.id, { monteurs: m })} />
            <div className="mp-reiskaart-voet">
              <Geboekt aan={h.geboekt} onChange={(v) => zetHotel(h.id, { geboekt: v })} />
              <Bijlagen lijst={h.bijlagen} onChange={(b) => zetHotel(h.id, { bijlagen: b, geboekt: h.geboekt || b.length > h.bijlagen.length })} />
            </div>
          </div>
        );
      })}

      <div className="mp-knoppen">
        <Button size="sm" variant="quiet" icon="plus" onClick={() => bewaar({
          verblijf,
          reizen: [...reizen, nieuweReis({
            soort: !reizen.some((r) => r.soort === "Heenreis") ? "Heenreis" : !reizen.some((r) => r.soort === "Terugreis") ? "Terugreis" : "Tussendoor",
            datum: !reizen.some((r) => r.soort === "Heenreis") ? eerste : laatste,
            vervoer: vervoerVoorstel(p),
          })],
        })}>Reis</Button>
        {verblijf === "Hotel" && <Button size="sm" variant="quiet" icon="plus" onClick={() => bewaar({ verblijf, hotels: [...hotels, nieuwHotel({ vanaf: eerste, tot: laatste, adres: p?.plaats ?? "" })] })}>Hotel</Button>}
      </div>
      <p className="caption fx-muted">Reis en hotel zijn na publiceren zichtbaar voor de monteurs en voor de administratie bij het controleren van de urenbriefjes. Een geüploade bevestiging zet de boeking op geboekt.</p>
    </section>
  );
}

export const reisSamenvatting = (r: Reis) => [datumLang(r.datum), r.vervoer, r.vertrek && `${r.vertrek}${r.aankomst ? `–${r.aankomst}` : ""}`].filter(Boolean).join(" · ");
