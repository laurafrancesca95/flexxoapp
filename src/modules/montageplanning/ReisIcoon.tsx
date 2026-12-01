// Iconen voor reis en hotel in dezelfde lijnstijl als het brandbook (24×24, lijn 1.75).
import { Icon } from "../../brand";
import type { Vervoer } from "./reis";

const PADEN: Record<string, string[]> = {
  vlucht: ["M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"],
  trein: ["M8 3.1V7a4 4 0 0 0 8 0V3.1", "m9 15-1-1", "m15 15 1-1", "M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z", "m8 19-2 3", "m16 19 2 3"],
  boot: ["M12 10.2V14", "M12 2v3", "M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6", "M19.4 20A11.6 11.6 0 0 0 21 14l-8.2-3.6a2 2 0 0 0-1.6 0L3 14a11.6 11.6 0 0 0 2.8 7.8", "M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"],
  hotel: ["M2 4v16", "M2 8h18a2 2 0 0 1 2 2v10", "M2 17h20", "M6 8v9"],
};

function Lijn({ paden, label }: { paden: string[]; label?: string }) {
  return (
    <svg className="fx-icon" viewBox="0 0 24 24" aria-hidden={label ? undefined : true} role={label ? "img" : undefined} aria-label={label}>
      {paden.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

export function VervoerIcoon({ vervoer }: { vervoer: Vervoer }) {
  if (vervoer === "Vlucht") return <Lijn paden={PADEN.vlucht} />;
  if (vervoer === "Trein") return <Lijn paden={PADEN.trein} />;
  if (vervoer === "Boot") return <Lijn paden={PADEN.boot} />;
  return <Icon name="truck" />;
}

export const HotelIcoon = () => <Lijn paden={PADEN.hotel} />;
