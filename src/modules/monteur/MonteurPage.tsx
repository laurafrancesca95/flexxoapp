// Module Montage: de gepubliceerde weekplanning van de monteur ("Mijn week") en per project alle orderinformatie.
// Tablet-first: grote tikvlakken, de dag van vandaag bovenaan.
import { useEffect, useState } from "react";
import { Alert, Button, Icon, StatusBadge } from "../../brand";
import { useSession } from "../../app/session";
import { href, navigate } from "../../app/router";
import { uren as urenFmt } from "../../app/format";
import type { Medewerker, Montageproject } from "../../core/data/exports";
import { AANREIS, dagVan, isWeekend, isoWeek, maandagVan, naarDate, plusDagen, weekDagen, weekSleutel, type Dag, type Equipment, type Inzet } from "../montageplanning/model";
import { weekVanMonteur, type Publicatie } from "../montageplanning/publicatie";
import { usePlanning } from "../montageplanning/usePlanning";
import { useDemoPlanning } from "../montageplanning/demo";
import { WeekbriefjeKaart, WeekbriefjePage, briefjeVan } from "./WeekbriefjePage";
import { opSlot } from "./weekbriefje";
import { useUren, type Uren } from "./useUren";
import { kanInvullen, totaal, urenTekst } from "./uren";
import { Opmerkingen, UrenDag } from "./UrenDag";
import { BouwdagrapportPage, RapportKaart } from "./BouwdagrapportPage";
import "./monteur.css";
import { openBijlage } from "../../core/bijlagen";
import { dagSoort, nachten, reisRond, reizenVoor, verblijfVan, type BijlageRef, type DagSoort } from "../montageplanning/reis";
import { reisSamenvatting } from "../montageplanning/ReisSectie";
import { HotelIcoon, VervoerIcoon } from "../montageplanning/ReisIcoon";

const vandaag = () => dagVan(new Date());
const datumLang = (d: Dag) => naarDate(d).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" });
const datumKort = (d: Dag, dag = false) => naarDate(d).toLocaleDateString("nl-NL", dag ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" });
const naam = (m?: Medewerker) => (m ? `${m.voornaam} ${m.achternaam}` : "Onbekend");
const LAND: Record<string, string> = { NL: "Nederland", DE: "Duitsland", BE: "België", PL: "Polen", FR: "Frankrijk", DK: "Denemarken" };

/** Kiest voor niet-monteurs (planner, manager) in de testfase een monteur om mee te kijken. */
function useMonteur(monteurs: Medewerker[]) {
  const { user } = useSession();
  const eigen = user?.role === "monteur" ? user.personeelsnummer : undefined;
  const [gekozen, setGekozen] = useState<string | undefined>(undefined);
  const pnr = eigen ?? gekozen ?? monteurs.find((m) => m.functie === "Hoofdmonteur")?.personeelsnummer;
  return { pnr, eigen: !!eigen, setGekozen };
}

export function MonteurPage({ path }: { path: string }) {
  const { data } = useSession();
  const planning = usePlanning();
  const uren = useUren();
  useDemoPlanning(planning);
  const rows = data?.rows;
  const monteurs = (rows?.medewerkers ?? []).filter((m) => m.afdeling === "Montage");
  const { pnr, eigen, setGekozen } = useMonteur(monteurs);

  if (!rows || !planning.geladen || !uren.geladen) return <p className="fx-muted">Planning laden…</p>;
  const projectnr = decodeURIComponent(path.split("/project/")[1] ?? "");
  const projecten = new Map(rows.montageprojecten.map((p) => [p.projectnummer, p]));
  const mensen = new Map(rows.medewerkers.map((m) => [m.personeelsnummer, m]));

  const kiezer = !eigen && (
    <label className="mt-kiezer">
      <span className="label">Bekijk als monteur</span>
      <select className="fx-select" value={pnr} onChange={(e) => setGekozen(e.target.value)}>
        {monteurs.map((m) => <option key={m.personeelsnummer} value={m.personeelsnummer}>{naam(m)}{m.team ? ` (${m.team})` : ""}</option>)}
      </select>
    </label>
  );

  if (path.startsWith("/monteur/uren")) {
    return (
      <div className="mt">
        {kiezer}
        {pnr && <WeekbriefjePage key={pnr} path={path} pnr={pnr} publicaties={planning.publicaties} projecten={projecten} mensen={mensen} uren={uren} />}
      </div>
    );
  }
  if (projectnr) {
    return <ProjectDetail p={projecten.get(projectnr)} nr={projectnr} pnr={pnr} publicaties={planning.publicaties} mensen={mensen} uren={uren} projecten={projecten} />;
  }
  const rapport = /^\/monteur\/rapport\/([^/]+)\/(\d{4}-\d{2}-\d{2})/.exec(path);
  if (rapport && pnr) {
    return <BouwdagrapportPage key={pnr} pnr={pnr} projectnummer={decodeURIComponent(rapport[1])} datum={rapport[2]} publicaties={planning.publicaties} projecten={projecten} mensen={mensen} uren={uren} />;
  }
  const dag = /^\/monteur\/dag\/(\d{4}-\d{2}-\d{2})/.exec(path)?.[1];
  if (dag && pnr) {
    return <div className="mt">{kiezer}<DagPagina key={pnr} pnr={pnr} datum={dag} publicaties={planning.publicaties} projecten={projecten} mensen={mensen} uren={uren} /></div>;
  }
  if (!planning.publicaties.length) {
    return (
      <div className="mt">
        {kiezer}
        <Alert tone="info" title="Nog geen planning gepubliceerd">Zodra de montageplanner een week publiceert, zie je hier je weekplanning.</Alert>
      </div>
    );
  }
  return <MijnWeek pnr={pnr!} kiezer={kiezer} publicaties={planning.publicaties} projecten={projecten} mensen={mensen} uren={uren} />;
}

// ---- Mijn week -------------------------------------------------------------------------
const SOORT_LABEL: Record<DagSoort, string> = { werk: "Werk", reis: "Reisdag", "reis-werk": "Reis + werk", "werk-reis": "Werk + reis" };

function soortVan(i: Inzet, d: Dag, p?: Montageproject): DagSoort {
  const dag = i.dagen.find((x) => x.datum === d);
  return dag ? dagSoort({ ...i, verblijf: verblijfVan(i, p) }, dag) : "werk";
}

function MijnWeek({ pnr, kiezer, publicaties, projecten, mensen, uren }: {
  pnr: string; kiezer: React.ReactNode; publicaties: Publicatie[]; projecten: Map<string, Montageproject>; mensen: Map<string, Medewerker>; uren: Uren;
}) {
  const [maandag, setMaandag] = useState(() => maandagVan(vandaag()));
  useEffect(() => { window.scrollTo(0, 0); }, [maandag]);
  const week = weekSleutel(maandag);
  const dagen = weekDagen(maandag);
  const pub = publicaties.find((p) => p.id === week);
  const mijn = weekVanMonteur(pub, pnr);
  const vd = vandaag();
  const { week: kw } = isoWeek(maandag);
  const opDag = (d: Dag) => (mijn?.inzet ?? []).filter((i) => i.dagen.some((x) => x.datum === d));
  const vandaagItems = dagen.includes(vd) ? opDag(vd) : [];
  const urenOp = (d: Dag) => uren.regels.filter((r) => r.personeelsnummer === pnr && r.datum === d);
  const briefje = briefjeVan(uren, publicaties, pnr, maandag);
  const slot = opSlot(briefje);
  const verwerkt = briefje.status === "verwerkt";
  const ditIsDezeWeek = maandag === maandagVan(vd);

  return (
    <div className="mt">
      {kiezer}
      <div className="mt-weekkop">
        <span className="mt-prev"><Button variant="secondary" icon="chevron-right" label="Vorige week" onClick={() => setMaandag(plusDagen(maandag, -7))} /></span>
        <div className="mt-weektitel">
          <span className="h2">Week {kw}</span>
          <span className="body-sm fx-muted">{datumKort(dagen[0])} t/m {datumKort(dagen[6])}</span>
        </div>
        <Button variant="secondary" icon="chevron-right" label="Volgende week" onClick={() => setMaandag(plusDagen(maandag, 7))} />
      </div>

      {!pub && <Alert tone="info" title="Deze week is nog niet gepubliceerd">De planner is nog bezig. Je krijgt hem te zien zodra hij gepubliceerd is.</Alert>}
      {pub && mijn?.afwezig && <Alert tone="info" title={mijn.afwezig.reden === "Ziek" ? "Je staat deze week ziek gemeld" : "Je hebt deze week verlof"}>Geen projecten voor jou ingepland.</Alert>}
      {pub && !mijn?.afwezig && !mijn?.team && <Alert tone="info" title="Je bent deze week niet ingedeeld">Neem contact op met de planning als dat niet klopt.</Alert>}

      {pub && mijn?.team && (
        <p className="mt-teamregel body-sm">
          <b>Team {mijn.team.nummer}</b>{mijn.team.voertuig ? ` · ${mijn.team.voertuig}` : ""} · {mijn.team.leden.map((l) => `${mensen.get(l)?.voornaam ?? l}${l === mijn.team!.bouwleider ? " (bouwleider)" : ""}${l === pnr ? " (jij)" : ""}`).join(", ")}
        </p>
      )}

      {ditIsDezeWeek && <WeekbriefjeKaart pnr={pnr} maandag={plusDagen(maandag, -7)} publicaties={publicaties} uren={uren} vorige />}

      {verwerkt && <Alert tone="success" title="Deze week is verwerkt">De administratie heeft je urenbriefje verwerkt. <a href={href(`/monteur/uren/${week}`)}>Bekijk het urenbriefje</a>.</Alert>}

      {!verwerkt && dagen.includes(vd) && pub && mijn?.team && (
        <section className="mt-vandaag" aria-label="Vandaag">
          <h2 className="label">Vandaag · {datumLang(vd)}</h2>
          {vandaagItems.map((i) => <OrderKaart key={i.id} i={i} d={vd} p={projecten.get(i.projectnummer)} groot gewijzigd={pub.gewijzigd.includes(i.id)} />)}
          {!vandaagItems.length && <p className="body mt-vrij">{isWeekend(vd) ? "Weekend. Niets ingepland." : "Vandaag niets ingepland."}</p>}
          <UrenDag pnr={pnr} datum={vd} orders={vandaagItems.map((i) => ({ i, p: projecten.get(i.projectnummer) }))} uren={uren} projecten={projecten} titel="Uren vandaag" opSlot={slot} />
          {vandaagItems.map((i) => <RapportKaart key={i.id} projectnummer={i.projectnummer} datum={vd} p={projecten.get(i.projectnummer)} uren={uren} />)}
        </section>
      )}

      {!verwerkt && pub && mijn?.team && (
        <section className="mt-week" aria-label="Weekplanning">
          <h2 className="mt-week-titel">Weekplanning</h2>
          <ol className="mt-weeklijst">
            {dagen.map((d) => {
              const items = opDag(d);
              const geklokt = totaal(urenOp(d), uren.nu).totaal;
              const aanvullen = kanInvullen(d, uren.nu, slot) && d < vd && items.length > 0 && !geklokt;
              return (
                <li key={d} className={`mt-wdag ${d === vd ? "is-today" : ""} ${isWeekend(d) ? "is-weekend" : ""} ${d < vd ? "is-voorbij" : ""}`}>
                  <a className="mt-wdag-kop" href={href(`/monteur/dag/${d}`)}>
                    <b>{datumKort(d, true)}</b>
                    {d === vd && <span className="mt-vandaag-tag">Vandaag</span>}
                    {geklokt > 0 && <span className="mt-wdag-uren">{urenTekst(geklokt)}</span>}
                    {aanvullen && <span className="mt-wdag-open"><Icon name="alert" />Uren aanvullen</span>}
                  </a>
                  {items.length ? (
                    <ul className="mt-wregels">
                      {items.map((i) => {
                        const p = projecten.get(i.projectnummer);
                        const soort = soortVan(i, d, p);
                        return (
                          <li key={i.id}>
                            <button type="button" className={`mt-wregel is-${soort}`} onClick={() => navigate(`/monteur/project/${encodeURIComponent(i.projectnummer)}`)}>
                              <span className="mt-wregel-nr"><span className="fx-code">{i.projectnummer}</span> {p?.klant ?? ""}</span>
                              <span className="mt-wregel-plaats">{p ? `${p.plaats} (${p.land})` : ""}</span>
                              <span className="mt-wregel-product">{p?.omschrijving ?? ""}</span>
                              <span className={`mt-soort is-${soort}`}>{SOORT_LABEL[soort]}</span>
                              {pub.gewijzigd.includes(i.id) && <span className="mt-gewijzigd">Gewijzigd</span>}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="body-sm fx-muted mt-wvrij">{isWeekend(d) ? "Weekend" : "Niets ingepland"}</p>}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {pub && mijn?.team && <WeekbriefjeKaart pnr={pnr} maandag={maandag} publicaties={publicaties} uren={uren} />}
    </div>
  );
}

// ---- Eén dag: uren en opmerkingen ---------------------------------------------------------
function DagPagina({ pnr, datum, publicaties, projecten, mensen, uren }: {
  pnr: string; datum: Dag; publicaties: Publicatie[]; projecten: Map<string, Montageproject>; mensen: Map<string, Medewerker>; uren: Uren;
}) {
  useEffect(() => { window.scrollTo(0, 0); }, [datum]);
  const pub = publicaties.find((p) => p.id === weekSleutel(maandagVan(datum)));
  const mijn = weekVanMonteur(pub, pnr);
  const orders = (mijn?.inzet ?? []).filter((i) => i.dagen.some((x) => x.datum === datum)).map((i) => ({ i, p: projecten.get(i.projectnummer) }));
  const naamMij = naam(mensen.get(pnr));
  return (
    <div className="mt">
      <div><Button variant="quiet" onClick={() => navigate("/monteur")}><span className="mt-terug"><Icon name="chevron-right" /></span>Terug naar mijn week</Button></div>
      <div className="mt-weekkop">
        <span className="mt-prev"><Button variant="secondary" icon="chevron-right" label="Vorige dag" onClick={() => navigate(`/monteur/dag/${plusDagen(datum, -1)}`)} /></span>
        <div className="mt-weektitel"><span className="h2 mt-hoofdletter">{datumLang(datum)}</span>{datum === vandaag() && <span className="body-sm fx-muted">Vandaag</span>}</div>
        <Button variant="secondary" icon="chevron-right" label="Volgende dag" onClick={() => navigate(`/monteur/dag/${plusDagen(datum, 1)}`)} />
      </div>
      {orders.map(({ i, p }) => <OrderKaart key={i.id} i={i} d={datum} p={p} />)}
      {!orders.length && <p className="body mt-vrij">Niets ingepland op deze dag.</p>}
      <UrenDag pnr={pnr} datum={datum} orders={orders} uren={uren} projecten={projecten} opSlot={opSlot(briefjeVan(uren, publicaties, pnr, maandagVan(datum)))} />
      {orders.map(({ i, p }) => <RapportKaart key={`r${i.id}`} projectnummer={i.projectnummer} datum={datum} p={p} uren={uren} />)}
      {orders.map(({ i, p }) => (
        <section key={i.id} className="mt-blok">
          <Opmerkingen projectnummer={i.projectnummer} datum={datum} pnr={pnr} naam={naamMij} uren={uren} titel={`Opmerkingen · ${p ? p.plaats : i.projectnummer}`} />
        </section>
      ))}
    </div>
  );
}

function EqLijst({ eq }: { eq: Equipment[] }) {
  if (!eq.length) return null;
  return (
    <ul className="mt-eq">
      {eq.map((e) => (
        <li key={e.id} className={e.bevestigd ? "is-ok" : "is-open"}>
          <Icon name={e.bevestigd ? "check-circle" : "clock"} />
          {e.aantal > 1 ? `${e.aantal}× ` : ""}{e.soort}{e.tijd ? ` om ${e.tijd}` : ""} · {e.bron === "Klant" ? "van de klant" : e.bron === "Huur" ? "gehuurd" : "eigen"}
          {!e.bevestigd && <span className="mt-eq-status"> · nog niet bevestigd</span>}
        </li>
      ))}
    </ul>
  );
}

function OrderKaart({ i, d, p, groot, gewijzigd }: { i: Inzet; d: Dag; p?: Montageproject; groot?: boolean; gewijzigd?: boolean }) {
  const dag = i.dagen.find((x) => x.datum === d)!;
  const eq = i.equipment.filter((e) => !e.dag || e.dag === d);
  const open = () => navigate(`/monteur/project/${encodeURIComponent(i.projectnummer)}`);
  return (
    <button type="button" className={`mt-order ${groot ? "is-groot" : ""}`} onClick={open} aria-label={`${p?.plaats ?? i.projectnummer}, ${dag.fase}. Open orderinformatie`}>
      <div className="mt-order-kop">
        <span className="mt-order-titel">{p ? `${p.plaats} (${p.land})` : i.projectnummer}</span>
        {gewijzigd && <StatusBadge tone="warning">Gewijzigd</StatusBadge>}
        <Icon name="chevron-right" className="mt-chevron" />
      </div>
      <span className="body-sm">{p?.omschrijving}{p?.silo ? ` · ${p.silo}` : ""}</span>
      <span className={`mt-fase ${dag.fase.startsWith(AANREIS) ? "is-reis" : ""}`}>{dag.fase}</span>
      <EqLijst eq={eq} />
      {i.notitie && <span className="mt-notitie"><Icon name="info" />{i.notitie}</span>}
      <span className="caption fx-muted"><span className="fx-code">{i.projectnummer}</span>{p ? ` · ${p.klant}` : ""}</span>
    </button>
  );
}

/** Reis en hotel zoals de planning ze heeft vastgelegd, met de boekingsbevestigingen. */
function ReisBlok({ i, p, pnr }: { i: Inzet; p?: Montageproject; pnr?: string }) {
  const verblijf = verblijfVan(i, p);
  const reizen = reizenVoor(i, pnr).sort((a, b) => a.datum.localeCompare(b.datum));
  const hotels = (i.hotels ?? []).filter((h) => !pnr || !h.monteurs.length || h.monteurs.includes(pnr));
  if (verblijf === "Thuis" && !reizen.length) {
    return (
      <section className="mt-blok">
        <h3 className="h3">Reis en verblijf</h3>
        <p className="body mt-reis-thuis"><Icon name="home" />Elke dag heen en weer, geen hotel.</p>
      </section>
    );
  }
  return (
    <section className="mt-blok">
      <h3 className="h3">Reis en verblijf</h3>
      <ul className="mt-reislijst">
        {reizen.map((r) => (
          <li key={r.id} className={reisRond(r) ? "is-ok" : "is-open"}>
            <span className="mt-reis-icoon"><VervoerIcoon vervoer={r.vervoer} /></span>
            <div>
              <b>{r.soort} · {reisSamenvatting(r)}</b>
              {(r.route || r.details) && <div className="body-sm">{[r.route, r.details].filter(Boolean).join(" · ")}</div>}
              {!reisRond(r) && <div className="caption mt-eq-status">Nog niet geboekt</div>}
              <BijlageKnoppen lijst={r.bijlagen} />
            </div>
          </li>
        ))}
        {verblijf === "Hotel" && hotels.map((h) => (
          <li key={h.id} className={h.geboekt ? "is-ok" : "is-open"}>
            <span className="mt-reis-icoon"><HotelIcoon /></span>
            <div>
              <b>{h.naam || "Hotel"} · {datumLang(h.vanaf)} tot {datumLang(h.tot)} ({nachten(h).length} {nachten(h).length === 1 ? "nacht" : "nachten"})</b>
              {h.adres && <div className="body-sm">{h.adres}</div>}
              {!h.geboekt && <div className="caption mt-eq-status">Nog niet geboekt</div>}
              <BijlageKnoppen lijst={h.bijlagen} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BijlageKnoppen({ lijst }: { lijst: BijlageRef[] }) {
  if (!lijst.length) return null;
  return (
    <div className="mt-bijlagen">
      {lijst.map((b) => <Button key={b.id} size="sm" variant="secondary" icon="file" onClick={() => openBijlage(b.id)}>{b.naam}</Button>)}
    </div>
  );
}

// ---- Orderinformatie ---------------------------------------------------------------------
function ProjectDetail({ p, nr, pnr, publicaties, mensen, uren, projecten }: {
  p?: Montageproject; nr: string; pnr?: string; publicaties: Publicatie[]; mensen: Map<string, Medewerker>; uren: Uren; projecten: Map<string, Montageproject>;
}) {
  useEffect(() => { window.scrollTo(0, 0); }, [nr]);
  // VC-uren zijn alleen voor de planning, niet voor monteurs.
  const { user } = useSession();
  const magVcZien = user?.role === "montageplanner" || user?.role === "manager";
  // Alle gepubliceerde dagen van dit project, over de weken heen, voor het team van de monteur (of alle teams).
  const items = publicaties.flatMap((pub) => pub.inzet.filter((i) => i.projectnummer === nr).map((i) => ({ i, pub })));
  const mijnTeams = new Set(publicaties.flatMap((pub) => pub.teams.filter((t) => pnr && t.leden.includes(pnr)).map((t) => `${pub.week}|${t.nummer}`)));
  const eigen = items.filter(({ i, pub }) => mijnTeams.has(`${pub.week}|${i.team}`));
  const toon = eigen.length ? eigen : items;
  const dagen = new Map<string, { fase: string; team: number }>();
  for (const { i } of toon) for (const d of i.dagen) dagen.set(d.datum, { fase: d.fase, team: i.team });
  const laatste = toon[toon.length - 1];
  const team = laatste?.pub.teams.find((t) => t.nummer === laatste.i.team);
  const notities = [...new Set(toon.map(({ i }) => i.notitie).filter(Boolean))];
  const eq = laatste?.i.equipment ?? [];
  const vandaagInzet = toon.find(({ i }) => i.dagen.some((d) => d.datum === vandaag()))?.i;
  const adres = p ? `${p.postcode ?? ""} ${p.plaats}, ${LAND[p.land] ?? p.land}`.trim() : "";

  return (
    <div className="mt">
      <div>
        <Button variant="quiet" onClick={() => (history.length > 1 ? history.back() : navigate("/monteur"))}><span className="mt-terug"><Icon name="chevron-right" /></span>Terug naar mijn week</Button>
      </div>
      {!p ? (
        <Alert tone="warning" title="Project niet gevonden">{nr} staat niet (meer) in de export Montageprojecten.</Alert>
      ) : (
        <>
          <section className="mt-blok mt-projectkop">
            <span className="fx-code">{p.projectnummer}</span>
            <h2 className="h1">{p.plaats} ({p.land})</h2>
            <p className="body">{p.omschrijving}{p.lining ? ", inclusief lining" : ""}</p>
            <div className="mt-knoppen">
              <a className="fx-btn fx-btn-secondary" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adres)}`} target="_blank" rel="noreferrer">
                <Icon name="truck" />Route
              </a>
            </div>
          </section>

          {pnr && vandaagInzet && <UrenDag pnr={pnr} datum={vandaag()} orders={[{ i: vandaagInzet, p }]} uren={uren} projecten={projecten} titel="Uren vandaag" />}

          <section className="mt-blok">
            <h3 className="h3">Order</h3>
            <dl className="mt-dl">
              <div><dt className="label">Klant</dt><dd>{p.klant}</dd></div>
              <div><dt className="label">Adres bouwplaats</dt><dd>{adres}</dd></div>
              <div><dt className="label">Product</dt><dd>{p.omschrijving}</dd></div>
              <div><dt className="label">Silo</dt><dd>{p.silo ?? "–"}</dd></div>
              <div><dt className="label">Soort</dt><dd>{p.soort}</dd></div>
              <div><dt className="label">Materiaal op locatie</dt><dd>{datumLang(dagVan(p.gewensteStart))}</dd></div>
              {magVcZien && <div><dt className="label">Begrote uren (alleen planner)</dt><dd>{urenFmt(p.vcUrenWerk)} werk · {urenFmt(p.vcUrenReis)} reis</dd></div>}
              <div><dt className="label">Werkvoorbereider</dt><dd>{p.werkvoorbereider ?? "–"}</dd></div>
            </dl>
            {p.opmerking && <p className="body-sm mt-opmerking"><Icon name="file" />{p.opmerking}</p>}
          </section>

          {notities.length > 0 && (
            <section className="mt-blok mt-bijzonder">
              <h3 className="h3">Bijzonderheden van de planning</h3>
              {notities.map((n) => <p key={n} className="body">{n}</p>)}
            </section>
          )}

          {laatste && <ReisBlok i={laatste.i} p={p} pnr={eigen.length ? pnr : undefined} />}

          <section className="mt-blok">
            <h3 className="h3">Planning</h3>
            {dagen.size ? (
              <ol className="mt-planning">
                {[...dagen.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, x]) => (
                  <li key={d} className={d === vandaag() ? "is-today" : ""}><span className="label">{datumLang(d)}</span><span>{x.fase}</span></li>
                ))}
              </ol>
            ) : <p className="body-sm fx-muted">Nog niet gepubliceerd.</p>}
          </section>

          {team && (
            <section className="mt-blok">
              <h3 className="h3">Team {team.nummer}{team.voertuig ? ` · ${team.voertuig}` : ""}</h3>
              <ul className="mt-leden">
                {team.leden.map((l) => <li key={l} className={l === team.bouwleider ? "is-bl" : ""}>{naam(mensen.get(l))}{l === team.bouwleider ? <span className="mt-bl">Bouwleider</span> : null}</li>)}
              </ul>
            </section>
          )}

          <section className="mt-blok">
            <h3 className="h3">Equipment</h3>
            {eq.length ? <EqLijst eq={eq} /> : <p className="body-sm fx-muted">Geen equipment ingepland.</p>}
          </section>

          {pnr && (
            <section className="mt-blok">
              <Opmerkingen projectnummer={nr} pnr={pnr} naam={naam(mensen.get(pnr))} uren={uren} titel="Opmerkingen bij deze order" />
            </section>
          )}

          <section className="mt-blok mt-volgt">
            <h3 className="h3">Tekeningen en paklijst</h3>
            <p className="body-sm fx-muted">Komt uit de projectmap zodra die gekoppeld is.</p>
          </section>
        </>
      )}
    </div>
  );
}
