// Uren en opmerkingen van de monteurs via de AppStore (testfase: in de browser).
import { useCallback, useEffect, useState } from "react";
import { store } from "../../core/store";
import type { Opmerking, Uurregel } from "./uren";

const C = { uren: "mt-uren", opmerkingen: "mt-opmerkingen" } as const;

export interface Uren {
  geladen: boolean;
  regels: Uurregel[];
  opmerkingen: Opmerking[];
  /** Wordt elke 30 seconden ververst zolang er een klok loopt. */
  nu: Date;
  bewaar(r: Uurregel | Uurregel[]): Promise<void>;
  verwijder(id: string): Promise<void>;
  opmerk(o: Opmerking): Promise<void>;
}

export function useUren(): Uren {
  const [geladen, setGeladen] = useState(false);
  const [regels, setRegels] = useState<Uurregel[]>([]);
  const [opmerkingen, setOpmerkingen] = useState<Opmerking[]>([]);
  const [nu, setNu] = useState(() => new Date());

  const laad = useCallback(async () => {
    const [r, o] = await Promise.all([store.get<Uurregel>(C.uren), store.get<Opmerking>(C.opmerkingen)]);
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
    geladen, regels, opmerkingen, nu,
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
  };
}
