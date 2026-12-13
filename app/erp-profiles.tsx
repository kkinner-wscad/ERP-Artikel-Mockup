"use client";

import type { ComponentType, ReactNode } from "react";
import { useLanguage, type Language } from "./i18n";
import "./erp-profiles.css";

export type View = "dashboard" | "parts" | "actions" | "projects" | "bom" | "erp-bom" | "api" | "settings" | "import" | "help" | "integration";
export type ProfileId = keyof typeof erpProfiles;
type NavItem = { view: View; label: string };
type NavProps = { items: NavItem[]; current: View; onNavigate: (view: View) => void };
type NavigatorProps = NavProps & { profileLabel: string };
type Profile = {
  id: string;
  label: string;
  brand: string;
  navigation: NavItem[];
  Navigation: ComponentType<NavigatorProps>;
  Shell: ComponentType<ShellProps>;
  itemNumber: string;
  itemNumberEnglish?: string;
  fieldLabels: Partial<Record<string, string>>;
  catalog: { presentation: "information" | "preview" | "inline"; details: string; panelTitle: string; recordAction: string };
};
export type ErpProfile = Profile;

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

function PlmNavigator(props: NavigatorProps) {
  const { t } = useLanguage();
  return <aside className="profile-navigator" aria-label={t("Navigator")}>
    <strong>{t("Navigator")}</strong>
    <NavigationGroups {...props} />
  </aside>;
}

function ErpNavigation(props: NavigatorProps) {
  return <div className="profile-tabs"><NavigationGroups {...props} /></div>;
}

function VaultNavigation(props: NavigatorProps) {
  const { t } = useLanguage();
  return <aside className="profile-navigator vault-navigator" aria-label={t("Navigationsfenster")}>
    <NavigationGroups {...props} />
  </aside>;
}

const integrationNavigation: NavItem[] = [
  { view: "integration", label: "Integrationsübersicht" },
  { view: "import", label: "Erstimport aus ELECTRIX" },
  { view: "actions", label: "ELECTRIX-Aufrufe" },
  { view: "projects", label: "ELECTRIX-Projekte" },
  { view: "bom", label: "ELECTRIX-Materialliste" },
  { view: "api", label: "API-Konsole" }, { view: "settings", label: "Verbindung" },
];

export const erpProfiles = {
  plm: {
    id: "plm", label: "PTC Windchill", brand: "Windchill · Mockup", Shell: ProfileShell,
    Navigation: PlmNavigator, itemNumber: "Nummer", fieldLabels: { description: "Name" },
    catalog: { presentation: "information", details: "Details", panelTitle: "Teile-Informationsseite", recordAction: "Informationen anzeigen" },
    navigation: [
      { view: "dashboard", label: "Startseite" }, { view: "parts", label: "Ordnerinhalt" },
      { view: "erp-bom", label: "Projektstücklisten" }, { view: "help", label: "Begriffshilfe" },
    ],
  },
  vault: {
    id: "vault", label: "Autodesk Vault Professional", brand: "Vault Professional · Mockup", Shell: ProfileShell,
    Navigation: VaultNavigation, itemNumber: "Artikelnummer", itemNumberEnglish: "Item Number", fieldLabels: { description: "Titel" },
    catalog: { presentation: "preview", details: "Allgemein", panelTitle: "Vorschaufenster", recordAction: "Artikel auswählen" },
    navigation: [
      { view: "parts", label: "Stammdaten" }, { view: "dashboard", label: "Übersicht" },
      { view: "erp-bom", label: "Projektstücklisten" }, { view: "help", label: "Begriffshilfe" },
    ],
  },
  erp: {
    id: "erp", label: "ERP · Listenansicht", brand: "ERP Control", Shell: ProfileShell,
    Navigation: ErpNavigation, itemNumber: "TeileID", fieldLabels: {},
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
  children: ReactNode;
};

function ProfileShell({ profile, view, onNavigate, onProfileChange, onLanguageChange, connectionLabel, onToggleConnection, children }: ShellProps) {
  const Navigation = profile.Navigation;
  const { language, t } = useLanguage();
  const profilePage = profile.navigation.find(item => item.view === view);
  const page = profilePage ?? integrationNavigation.find(item => item.view === view);
  return (
    <div className={"profile-shell profile-" + profile.id}>
      <header className="profile-header">
        <button type="button" className="profile-brand" onClick={() => onNavigate("dashboard")}>{t(profile.brand)}</button>
        <div className="profile-tools">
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
        </div>
      </header>
      <Navigation profileLabel={profile.label} items={profile.navigation} current={view} onNavigate={onNavigate} />
      <main className="workspace profile-content">
        <p className="profile-page-area">{profilePage ? t(profile.label) : "WSCAD / ELECTRIX"}</p>
        <h1 className="profile-page-title">{t(page?.label ?? "")}</h1>
        {children}
      </main>
    </div>
  );
}
