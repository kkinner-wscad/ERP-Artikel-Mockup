"use client";

import { createContext, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useLanguage, type Language } from "./i18n";
import "./erp-profiles.css";

export type View = "dashboard" | "parts" | "actions" | "projects" | "bom" | "erp-bom" | "settings" | "import" | "help" | "integration";
export type ProfileId = keyof typeof erpProfiles;
type NavItem = { view: View; label: string };
type NavProps = { items: NavItem[]; current: View; onNavigate: (view: View) => void };
type NavigatorProps = NavProps & { profileLabel: string };
type Profile = {
  id: string;
  label: string;
  brand: string;
  navigation: NavItem[];
  Shell: ComponentType<ShellProps>;
  itemNumber: string;
  itemNumberEnglish?: string;
  fieldLabels: Partial<Record<string, string>>;
  catalog: { presentation: "information" | "preview" | "widgets" | "inline"; details: string; panelTitle: string; recordAction: string };
};
export type ErpProfile = Profile;
export const ExperienceSearchContext = createContext("");

function Tabs({ items, current, onNavigate }: NavProps) {
  const { t } = useLanguage();
  return items.map(({ view, label }) => <button key={view} type="button"
    aria-current={current === view ? "page" : undefined} onClick={() => onNavigate(view)}>{t(label)}</button>);
}

function NavigationGroups({ profileLabel, ...props }: NavigatorProps) {
  const { t } = useLanguage();
  return <>
    <nav className="profile-nav-group" aria-labelledby="profile-nav-heading">
      <h2 id="profile-nav-heading">{t(profileLabel)}</h2>
      <div className="profile-nav-items"><Tabs {...props} /></div>
    </nav>
    <nav className="profile-nav-group profile-nav-integration" aria-labelledby="integration-nav-heading">
      <h2 id="integration-nav-heading">WSCAD / ELECTRIX</h2>
      <div className="profile-nav-items"><Tabs {...props} items={integrationNavigation} /></div>
    </nav>
  </>;
}

const integrationNavigation: NavItem[] = [
  { view: "integration", label: "Integrationsübersicht" },
  { view: "import", label: "Erstimport aus ELECTRIX" },
  { view: "actions", label: "ELECTRIX-Aufrufe" },
  { view: "projects", label: "ELECTRIX-Projekte" },
  { view: "bom", label: "ELECTRIX-Materialliste" },
  { view: "settings", label: "Verbindung" },
];

export const erpProfiles = {
  plm: {
    id: "plm", label: "PTC Windchill", brand: "Windchill · Mockup", Shell: WindchillShell,
    itemNumber: "Nummer", fieldLabels: { description: "Name" },
    catalog: { presentation: "information", details: "Details", panelTitle: "Teile-Informationsseite", recordAction: "Informationen anzeigen" },
    navigation: [
      { view: "dashboard", label: "Startseite" }, { view: "parts", label: "Ordnerinhalt" },
      { view: "erp-bom", label: "Projektstücklisten" }, { view: "help", label: "Begriffshilfe" },
    ],
  },
  vault: {
    id: "vault", label: "Autodesk Vault Professional", brand: "Vault Professional · Mockup", Shell: VaultShell,
    itemNumber: "Artikelnummer", itemNumberEnglish: "Item Number", fieldLabels: { description: "Titel" },
    catalog: { presentation: "preview", details: "Allgemein", panelTitle: "Vorschaufenster", recordAction: "Artikel auswählen" },
    navigation: [
      { view: "parts", label: "Stammdaten" }, { view: "dashboard", label: "Übersicht" },
      { view: "erp-bom", label: "Projektstücklisten" }, { view: "help", label: "Begriffshilfe" },
    ],
  },
  experience: {
    id: "experience", label: "3DEXPERIENCE", brand: "3DEXPERIENCE · Mockup", Shell: ExperienceShell,
    itemNumber: "Enterprise Item Number", fieldLabels: { description: "Titel" },
    catalog: { presentation: "widgets", details: "Details", panelTitle: "Eigenschaften", recordAction: "Artikel auswählen" },
    navigation: [
      { view: "dashboard", label: "3DDashboard" }, { view: "parts", label: "Engineering Items" },
      { view: "erp-bom", label: "Projektstücklisten" }, { view: "help", label: "Begriffshilfe" },
    ],
  },
  erp: {
    id: "erp", label: "ERP · Listenansicht", brand: "ERP Control", Shell: ErpShell,
    itemNumber: "TeileID", fieldLabels: {},
    catalog: { presentation: "inline", details: "Details", panelTitle: "Artikeldetails", recordAction: "Artikeldetails anzeigen" },
    navigation: [
      { view: "dashboard", label: "Übersicht" }, { view: "parts", label: "Artikelstamm" },
      { view: "erp-bom", label: "Projektstücklisten" }, { view: "help", label: "Begriffshilfe" },
    ],
  },
} satisfies Record<string, Profile>;

export function isProfileId(value: string | null): value is ProfileId {
  return value !== null && Object.hasOwn(erpProfiles, value);
}

type ShellProps = {
  profile: Profile;
  view: View;
  onNavigate: (view: View) => void;
  onProfileChange: (id: ProfileId) => void;
  onLanguageChange: (language: Language) => void;
  connectionLabel: string;
  onToggleConnection: () => void;
  onOpenQa?: () => void;
  children: ReactNode;
};

function ProfileTools({ profile, onProfileChange, onLanguageChange, connectionLabel, onToggleConnection, onOpenQa }: Omit<ShellProps, "view" | "onNavigate" | "children">) {
  const { language, t } = useLanguage();
  return <div className="profile-tools">
    <label>{t("Oberfläche")}
      <select value={profile.id} onChange={event => {
        const next = event.target.value;
        if (isProfileId(next)) onProfileChange(next);
      }}>
        {Object.values(erpProfiles).map(item => <option key={item.id} value={item.id}>{t(item.label)}</option>)}
      </select>
    </label>
    <label>{t("Sprache")}
      <select value={language} onChange={event => onLanguageChange(event.target.value === "en" ? "en" : "de")}>
        <option value="de" lang="de">Deutsch</option>
        <option value="en" lang="en">English</option>
      </select>
    </label>
    <button type="button" className="secondary" onClick={onToggleConnection}>ELECTRIX · {connectionLabel}</button>
    {onOpenQa && <button type="button" className="secondary" onClick={onOpenQa}>{t("QA-Bereich")}</button>}
  </div>;
}

function navigationProps({ profile, view, onNavigate }: ShellProps): NavigatorProps {
  return { profileLabel: profile.label, items: profile.navigation, current: view, onNavigate };
}

function locationFor(profile: Profile, view: View) {
  const page = profile.navigation.find(item => item.view === view);
  return { area: page ? profile.label : "WSCAD / ELECTRIX", page: page?.label ?? integrationNavigation.find(item => item.view === view)?.label ?? "" };
}

function WindchillShell(props: ShellProps) {
  const { profile, view, onNavigate, children } = props;
  const { t } = useLanguage();
  const { area, page } = locationFor(profile, view);
  return <div className="profile-shell profile-plm">
    <header className="profile-header windchill-header">
      <button type="button" className="profile-brand windchill-brand" aria-label={`PTC ${profile.brand} — ${t("Startseite")}`} onClick={() => onNavigate("dashboard")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- Bundled, fixed-size branding asset. */}
        <img src="/ptc-logo.png" alt="" width={448} height={174} />
        <span>{profile.brand}</span>
      </button>
      <ProfileTools {...props} />
    </header>
    <aside className="profile-navigator windchill-navigator" aria-label={t("Navigator")}>
      <div className="windchill-navigator-title"><strong>{t("Navigator")}</strong></div>
      <NavigationGroups {...navigationProps(props)} />
    </aside>
    <main className="workspace profile-content windchill-content">
      <div className="windchill-location">
        {view === "dashboard" ? <span>{t(area)}</span> : <button type="button" onClick={() => onNavigate(area === profile.label ? "dashboard" : "integration")}>{t(area)}</button>}
        <span aria-hidden="true">›</span><span>{t(page)}</span>
      </div>
      <h1 className="profile-page-title">{t(page)}</h1>
      {children}
    </main>
  </div>;
}

function VaultShell(props: ShellProps) {
  const { profile, view, onNavigate, children } = props;
  const { t } = useLanguage();
  const { area, page } = locationFor(profile, view);
  const [navigatorVisible, setNavigatorVisible] = useState(true);
  const [previewVisible, setPreviewVisible] = useState(true);
  const [propertiesVisible, setPropertiesVisible] = useState(true);
  return <div className="profile-shell profile-vault" data-navigator={navigatorVisible} data-preview={previewVisible} data-properties={propertiesVisible}>
    <header className="profile-header vault-titlebar">
      <button type="button" className="profile-brand vault-brand" aria-label={`${profile.brand} — ${t("Übersicht")}`} onClick={() => onNavigate("dashboard")}>
        <span className="vault-wordmark">
          {/* eslint-disable-next-line @next/next/no-img-element -- Bundled branding with a fixed crop. */}
          <img src="/vault-professional-logo.png" alt="" width={1024} height={1024} />
        </span>
        <span>Mockup</span>
      </button>
      <ProfileTools {...props} />
    </header>
    <div className="vault-commandbar" role="group" aria-label={t("Ansicht")}>
      <button type="button" aria-pressed={navigatorVisible} onClick={() => setNavigatorVisible(!navigatorVisible)}>
        <span className="vault-pane-icon" aria-hidden="true" />{t("Navigationsfenster")}
      </button>
      <button type="button" aria-pressed={previewVisible} disabled={view !== "parts"} onClick={() => setPreviewVisible(!previewVisible)}>
        <span className="vault-pane-icon vault-pane-bottom" aria-hidden="true" />{t("Vorschaufenster")}
      </button>
      <button type="button" aria-pressed={propertiesVisible} aria-controls={view === "parts" ? "vault-item-properties" : undefined}
        disabled={view !== "parts"} onClick={() => setPropertiesVisible(visible => !visible)}>
        <span className="vault-pane-icon vault-pane-right" aria-hidden="true" />{t("Eigenschaften")}
      </button>
    </div>
    {navigatorVisible && <aside className="profile-navigator vault-navigator" aria-label={t("Navigationsfenster")}>
      <NavigationGroups {...navigationProps(props)} />
    </aside>}
    <main className="workspace profile-content vault-content">
      <div className="vault-view-tab"><span className="vault-pane-icon" aria-hidden="true" /><h1 className="profile-page-title">{t(page)}</h1>
        {area !== profile.label && <span className="vault-view-area">{area}</span>}
      </div>
      {children}
    </main>
  </div>;
}

function ExperienceShell(props: ShellProps) {
  const { profile, view, onNavigate, children } = props;
  const { t } = useLanguage();
  const { area, page } = locationFor(profile, view);
  const [searchText, setSearchText] = useState("");
  const [query, setQuery] = useState("");
  const integrationMenu = useRef<HTMLDetailsElement>(null);

  return <div className="profile-shell profile-experience">
    <header className="profile-header experience-header">
      <button type="button" className="profile-brand experience-brand" aria-label={`${profile.brand} · 3DDashboard`} onClick={() => onNavigate("dashboard")}>
        <span className="experience-compass" aria-hidden="true">3D</span>
        {/* eslint-disable-next-line @next/next/no-img-element -- Bundled, fixed-size branding asset. */}
        <img src="/3dexperience-logo.png" alt="" width={677} height={110} />
      </button>
      <form className="experience-search" role="search" onSubmit={event => {
        event.preventDefault();
        setQuery(searchText.trim());
        onNavigate("parts");
      }}>
        <input type="search" aria-label={t("Engineering Items suchen")} placeholder={t("Engineering Items suchen")} value={searchText}
          onChange={event => {
            setSearchText(event.target.value);
            if (!event.target.value) setQuery("");
          }} />
        <button type="submit" aria-label={t("Suchen")}><span className="experience-search-icon" aria-hidden="true" /></button>
      </form>
      <ProfileTools {...props} />
    </header>
    <div className="experience-tabbar">
      <nav className="experience-tabs" aria-label="3DDashboard"><Tabs {...navigationProps(props)} /></nav>
      <details className="experience-menu" ref={integrationMenu}>
        <summary className={area === "WSCAD / ELECTRIX" ? "active" : undefined}>WSCAD / ELECTRIX</summary>
        <nav className="experience-menu-items" aria-label="WSCAD / ELECTRIX">
          <Tabs items={integrationNavigation} current={view} onNavigate={next => {
            if (integrationMenu.current) integrationMenu.current.open = false;
            onNavigate(next);
          }} />
        </nav>
      </details>
    </div>
    <main className="workspace profile-content experience-content">
      <div className="experience-workspace-heading">
        <span className="experience-location">{area === profile.label ? "3DDashboard" : area}</span>
        <h1 className="profile-page-title">{t(page)}</h1>
      </div>
      <ExperienceSearchContext.Provider value={query}>
        {view === "parts" || view === "dashboard" ? children : <section className="experience-widget experience-route-widget" aria-label={t(page)}>
          <div className="experience-widget-heading"><span aria-hidden="true" /><strong>{t(page)}</strong></div>
          <div className="experience-widget-body">{children}</div>
        </section>}
      </ExperienceSearchContext.Provider>
    </main>
  </div>;
}

function ErpShell(props: ShellProps) {
  const { profile, view, onNavigate, children } = props;
  const { t } = useLanguage();
  const { area, page } = locationFor(profile, view);
  return <div className="profile-shell profile-erp">
    <header className="profile-header">
      <button type="button" className="profile-brand" onClick={() => onNavigate("dashboard")}>{profile.brand}</button>
      <ProfileTools {...props} />
    </header>
    <div className="profile-tabs"><NavigationGroups {...navigationProps(props)} /></div>
    <main className="workspace profile-content">
      <p className="profile-page-area">{t(area)}</p>
      <h1 className="profile-page-title">{t(page)}</h1>
      {children}
    </main>
  </div>;
}
