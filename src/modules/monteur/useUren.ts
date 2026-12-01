// Uren, opmerkingen, bouwdagrapporten en weekurenbriefjes van de monteurs via de AppStore (testfase: in de browser).
import { useCallback, useEffect, useState } from "react";
import { store } from "../../core/store";
import type { Opmerking, Uurregel } from "./uren";
import type { Bouwdagrapport } from "./bouwdagrapport";
import type { Weekbriefje } from "./weekbriefje";

const C = { uren: "mt-uren", opmerkingen: "mt-opmerkingen", rapporten: "mt-bouwdagrapporten", briefjes: "mt-weekbriefjes" } as const;

export interface Uren {
  geladen: boolean;
  regels: Uurregel[];
  opmerkingen: Opmerking[];
  rapporten: Bouwdagrapport[];
  briefjes: Weekbriefje[];
  /** Wordt elke 30 seconden ververst zolang er een klok loopt. */
  nu: Date;
  bewaar(r: Uurregel | Uurregel[]): Promise<void>;
  verwijder(id: string): Promise<void>;
  opmerk(o: Opmerking): Promise<void>;
  bewaarRapport(r: Bouwdagrapport): Promise<void>;
  bewaarBriefje(b: Weekbriefje): Promise<void>;
}

export function useUren(): Uren {
  const [geladen, setGeladen] = useState(false);
  const [regels, setRegels] = useState<Uurregel[]>([]);
  const [opmerkingen, setOpmerkingen] = useState<Opmerking[]>([]);
  const [rapporten, setRapporten] = useState<Bouwdagrapport[]>([]);
  const [briefjes, setBriefjes] = useState<Weekbriefje[]>([]);
  const [nu, setNu] = useState(() => new Date());

  const laad = useCallback(async () => {
    const [r, o, b, w] = await Promise.all([
      store.get<Uurregel>(C.uren), store.get<Opmerking>(C.opmerkingen), store.get<Bouwdagrapport>(C.rapporten), store.get<Weekbriefje>(C.briefjes),
    ]);
    setBriefjes(w);
    setRapporten(b);
    setRegels(r);
    setOpmerkingen(o);
    setGeladen(true);
  }, []);
  useEffect(() => { laad(); }, [laad]);

  const looptIets = regels.some((r) => !r.tot);
  useEffect(() => {
    if (!looptIets) return;
    const t = window.setInterval(() => setNu(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, [looptIets]);

  return {
    geladen, regels, opmerkingen, rapporten, briefjes, nu,
    async bewaar(x) {
      const lijst = Array.isArray(x) ? x : [x];
      for (const r of lijst) await store.put(C.uren, r);
      const ids = new Set(lijst.map((r) => r.id));
      setRegels((cur) => [...cur.filter((r) => !ids.has(r.id)), ...lijst]);
      setNu(new Date());
    },
    async verwijder(id) {
      await store.remove(C.uren, id);
      setRegels((cur) => cur.filter((r) => r.id !== id));
    },
    async opmerk(o) {
      await store.put(C.opmerkingen, o);
      setOpmerkingen((cur) => [...cur.filter((x) => x.id !== o.id), o]);
    },
    async bewaarRapport(r) {
      await store.put(C.rapporten, r);
      setRapporten((cur) => [...cur.filter((x) => x.id !== r.id), r]);
    },
    async bewaarBriefje(b) {
      await store.put(C.briefjes, b);
      setBriefjes((cur) => [...cur.filter((x) => x.id !== b.id), b]);
    },
  };
}
