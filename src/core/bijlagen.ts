// Bijlagen (bijv. boekingsbevestigingen). Testfase: in de browser, elk bestand in een eigen sleutel,
// zodat één groot bestand de rest van de opslag niet meesleept. Later: SharePoint/OneDrive via M365.
import { store } from "./store";

export interface Bijlage {
  id: string;
  naam: string;
  type: string;
  grootte: number;
  data: string; // data-URL
  geuploadOp: string;
  door?: string;
}

export const MAX_BIJLAGE = 2 * 1024 * 1024;
export const BIJLAGE_TYPES = ".pdf,.png,.jpg,.jpeg,.eml,.msg,application/pdf,image/*";

const sleutel = (id: string) => `bijlage-${id}`;

const leesAlsData = (f: File) =>
  new Promise<string>((ok, fout) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fout(r.error);
    r.readAsDataURL(f);
  });

/** Bewaart een bestand en geeft de verwijzing terug. Gooit een fout met een leesbare tekst. */
export async function bewaarBijlage(f: File, door?: string) {
  if (f.size > MAX_BIJLAGE) throw new Error(`${f.name} is te groot (max. 2 MB in de testomgeving).`);
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const b: Bijlage = { id, naam: f.name, type: f.type || "application/octet-stream", grootte: f.size, data: await leesAlsData(f), geuploadOp: new Date().toISOString(), door };
  await store.put(sleutel(id), b);
  if (!(await store.get<Bijlage>(sleutel(id))).length) throw new Error("De opslag in deze browser is vol. Verwijder eerst een andere bijlage.");
  return { id, naam: b.naam, type: b.type, grootte: b.grootte };
}

export async function haalBijlage(id: string) {
  return (await store.get<Bijlage>(sleutel(id)))[0];
}

export async function verwijderBijlage(id: string) {
  await store.remove(sleutel(id), id);
}

/** Opent de bijlage in een nieuw tabblad (pdf en afbeeldingen) of downloadt hem. */
export async function openBijlage(id: string) {
  const b = await haalBijlage(id);
  if (!b) return false;
  const blob = await (await fetch(b.data)).blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  if (/^(application\/pdf|image\/)/.test(b.type)) a.target = "_blank";
  else a.download = b.naam;
  a.rel = "noopener";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

export const grootteTekst = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`);
