import { useEffect, useRef } from "react";
import { Alert, AppShell, type NavItem } from "../brand";
import { roleById, canSee, canManage, type ModuleId } from "../core/roles";
import { MODULES } from "../modules/registry";
import { Home } from "../pages/Home";
import { Login } from "../pages/Login";
import { ModulePreview } from "../pages/ModulePreview";
import { MontageplanningPage } from "../modules/montageplanning/MontageplanningPage";
import { MonteurPage } from "../modules/monteur/MonteurPage";
import { MedewerkerPage } from "../modules/medewerker/MedewerkerPage";
import { AdministratiePage } from "../modules/administratie/AdministratiePage";
import { Beheer } from "../pages/Beheer";
import { Gegevens } from "../pages/Gegevens";
import { Profiel } from "../pages/Profiel";
import { useSession } from "./session";
import { href, navigate, useRoute } from "./router";
import { isTestMode } from "../core/config";

export function App() {
  const { user, authReady } = useSession();
  const path = useRoute();
  const shellRef = useRef<HTMLDivElement>(null);

  // De avatar in de topbalk opent het profiel (ook met toetsenbord).
  useEffect(() => {
    const el = shellRef.current?.querySelector<HTMLElement>(".fx-avatar");
    if (!el) return;
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.setAttribute("aria-label", "Profiel en rol wisselen");
    const open = () => navigate("/profiel");
    const key = (e: KeyboardEvent) => (e.key === "Enter" || e.key === " ") && open();
    el.addEventListener("click", open);
    el.addEventListener("keydown", key);
    return () => {
      el.removeEventListener("click", open);
      el.removeEventListener("keydown", key);
    };
  });

  if (!authReady) return null;
  if (!user) return <Login />;

  const role = roleById(user.role);
  const nav: NavItem[] = [
    { id: "/", label: "Overzicht", icon: "home", href: href("/"), tab: true, tabLabel: "Start" },
    { group: "Modules" },
    ...role.modules.map((id, i) => ({
      id: `/${id}`, label: MODULES[id].label, icon: MODULES[id].icon, href: href(`/${id}`), tab: i < 4, tabLabel: MODULES[id].tabLabel,
    })),
    ...(canManage(user.role) ? [{ group: "Beheer" }, { id: "/beheer", label: "Beheer", icon: "users" as const, href: href("/beheer"), tabLabel: "Beheer" }] : []),
    ...(isTestMode ? [{ group: "Testomgeving" }, { id: "/gegevens", label: "Gegevens", icon: "file" as const, href: href("/gegevens"), tabLabel: "Gegevens" }] : []),
  ];

  // Oude adressen van voor het hernoemen (Montage → Monteur, Collega → Medewerker) blijven werken.
  const oud = /^\/(montage|collega)(?=\/|$)/.exec(path);
  if (oud) {
    navigate(path.replace(oud[0], oud[1] === "montage" ? "/monteur" : "/medewerker"));
    return null;
  }
  const seg = path.split("/")[1] ?? "";
  let title: string | undefined;
  let eyebrow: string | undefined;
  let page;
  if (path === "/") {
    page = <Home />;
  } else if (seg in MODULES) {
    const id = seg as ModuleId;
    if (canSee(user.role, id)) {
      title = MODULES[id].label;
      eyebrow = "Module";
      page = id === "montageplanning" ? <MontageplanningPage /> : id === "monteur" ? <MonteurPage path={path} /> : id === "medewerker" ? <MedewerkerPage path={path} /> : id === "administratie" ? <AdministratiePage path={path} /> : <ModulePreview id={id} />;
      if (id === "monteur") title = path.includes("/project/") ? "Orderinformatie" : path.includes("/uren") ? "Urenbriefje" : path.includes("/dag/") ? "Uren en opmerkingen" : path.includes("/rapport/") ? "Bouwdagrapport" : "Mijn week";
      if (id === "medewerker") title = "Verlof";
      if (id === "administratie") title = path.includes("/briefje/") ? "Urenbriefje controleren" : "Administratie";
    } else {
      title = MODULES[id].label;
      page = <Alert tone="warning" title="Geen toegang">Deze module hoort niet bij de rol {role.label.toLowerCase()}. <a href="#/">Terug naar het overzicht</a>.</Alert>;
    }
  } else if (seg === "beheer") {
    title = "Beheer";
    page = canManage(user.role) ? <Beheer /> : <Alert tone="warning" title="Geen toegang">Beheer is alleen voor managers. <a href="#/">Terug naar het overzicht</a>.</Alert>;
  } else if (seg === "gegevens") {
    title = "Gegevens";
    eyebrow = "Testomgeving";
    page = <Gegevens />;
  } else if (seg === "profiel") {
    title = "Profiel";
    page = <Profiel />;
  } else {
    title = "Pagina niet gevonden";
    page = <Alert tone="info">Deze pagina bestaat niet. <a href="#/">Terug naar het overzicht</a>.</Alert>;
  }

  const active = seg in MODULES || seg === "gegevens" || seg === "beheer" ? `/${seg}` : path === "/" ? "/" : undefined;

  return (
    <div ref={shellRef} className="app-frame">
      <AppShell nav={nav} active={active} user={avatarName(user.name)} title={title} eyebrow={eyebrow}>
        {page}
      </AppShell>
    </div>
  );
}

/** "Thijs van den Berg" -> "Thijs Berg", zodat de avatar "TB" toont. */
function avatarName(name: string) {
  const parts = name.split(" ");
  return parts.length > 2 ? `${parts[0]} ${parts[parts.length - 1]}` : name;
}
