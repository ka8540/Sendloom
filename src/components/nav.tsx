"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  ArrowLeft,
  ChartNoAxesCombined,
  ChevronDown,
  CircleUserRound,
  FileSpreadsheet,
  House,
  LayoutDashboard,
  Mail,
  MousePointerClick,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  SendHorizontal,
  ShieldUser,
  UserRoundSearch,
  Users,
} from "lucide-react";
import { BrandText } from "@/components/brand-text";
import { SendloomLogo } from "@/components/sendloom-logo";
import { SessionControls } from "@/components/session-controls";

const SIDEBAR_COLLAPSED_STORAGE_KEY = "sendloom.sidebarCollapsed";
const SIDEBAR_COLLAPSED_COOKIE_NAME = "sendloom_sidebar_collapsed";
const SIDEBAR_COLLAPSED_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const ANALYSIS_NAVIGATION_ID = "analysis-sidebar-navigation";
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function readStoredCookieSidebarCollapsed() {
  try {
    const cookie = document.cookie
      .split("; ")
      .find((entry) => entry.startsWith(`${SIDEBAR_COLLAPSED_COOKIE_NAME}=`))
      ?.split("=")[1];

    if (cookie === "true") {
      return true;
    }

    if (cookie === "false") {
      return false;
    }
  } catch {
    return null;
  }

  return null;
}

function readStoredSidebarCollapsed(fallback: boolean) {
  const cookieValue = readStoredCookieSidebarCollapsed();
  if (cookieValue !== null) {
    return cookieValue;
  }

  try {
    const storedValue = window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY);

    if (storedValue === "true") {
      return true;
    }

    if (storedValue === "false") {
      return false;
    }
  } catch {
    return fallback;
  }

  return fallback;
}

function storeSidebarCollapsed(collapsed: boolean) {
  try {
    document.documentElement.dataset.sidebarCollapsed = collapsed ? "true" : "false";
    document.cookie = `${SIDEBAR_COLLAPSED_COOKIE_NAME}=${collapsed ? "true" : "false"}; path=/; max-age=${SIDEBAR_COLLAPSED_COOKIE_MAX_AGE}; SameSite=Lax`;
  } catch {
    // Keep the current session state usable if cookies are unavailable.
  }

  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? "true" : "false");
  } catch {
    // Keep the in-memory sidebar state usable when storage is unavailable.
  }
}

type NavItem = {
  href: Route;
  label: string;
  icon: LucideIcon;
  /** Heading shown before the first item in a workspace section. */
  section?: string;
  /** Match only the exact pathname, not sub-paths */
  exact?: boolean;
};

export function AppNav({
  initialCollapsed = false,
  isAdmin = false,
  profilePhotoUrl = null
}: {
  initialCollapsed?: boolean;
  isAdmin?: boolean;
  profilePhotoUrl?: string | null;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const analysisRouteActive = pathname === "/analysis" || pathname.startsWith("/analysis/");
  const [analysisOpen, setAnalysisOpen] = useState(analysisRouteActive);
  const analysisToggle = useRef<HTMLButtonElement>(null);
  const previousPathnameRef = useRef(pathname);
  const toggleCollapsed = useCallback(() => {
    setCollapsed((current) => {
      const nextCollapsed = !current;
      storeSidebarCollapsed(nextCollapsed);
      return nextCollapsed;
    });
  }, []);

  useIsomorphicLayoutEffect(() => {
    const storedCollapsed = readStoredSidebarCollapsed(initialCollapsed);
    setCollapsed(storedCollapsed);
    storeSidebarCollapsed(storedCollapsed);
  }, [initialCollapsed]);

  useEffect(() => {
    if (previousPathnameRef.current === pathname) {
      return;
    }

    previousPathnameRef.current = pathname;
    setAnalysisOpen(analysisRouteActive);
  }, [analysisRouteActive, pathname]);

  const items: NavItem[] = isAdmin
    ? [
        { href: "/admin" as Route, label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/admin/users" as Route, label: "Users", icon: Users },
        { href: "/admin/analytics" as Route, label: "Analytics", icon: ChartNoAxesCombined },
        { href: "/admin/operations" as Route, label: "Operations", icon: Activity },
        { href: "/admin/communications" as Route, label: "Communications", icon: SendHorizontal },
        { href: "/admin/audit" as Route, label: "Audit & Security", icon: ShieldUser },
      ]
    : [
        { href: "/workspace" as Route, label: "Overview", icon: House, section: "Workspace" },
        { href: "/prospects" as Route, label: "Discover", icon: UserRoundSearch },
        { href: "/imports" as Route, label: "Imports", icon: FileSpreadsheet, section: "Outreach" },
        { href: "/templates" as Route, label: "Templates", icon: ScrollText },
        { href: "/campaigns" as Route, label: "Sequences", icon: SendHorizontal },
        { href: "/analysis" as Route, label: "Analysis", icon: ChartNoAxesCombined, section: "Reports" },
      ];

  const analysisItems: NavItem[] = [
    { href: "/analysis" as Route, label: "Summary", icon: LayoutDashboard },
    { href: "/analysis/engagement" as Route, label: "Engagement", icon: MousePointerClick },
    { href: "/analysis/sequences" as Route, label: "Sequences", icon: SendHorizontal },
    { href: "/analysis/reliability" as Route, label: "Reliability", icon: Activity },
    { href: "/analysis/senders" as Route, label: "Senders", icon: Mail }
  ];

  // Account is a settings/utility item, deliberately kept OUT of the primary
  // product navigation. Non-admins get it in the lower footer section (below
  // the theme control, above logout); admins manage accounts elsewhere.
  const accountHref = "/account" as Route;
  const accountActive = pathname === accountHref || pathname.startsWith(`${accountHref}/`);
  // The avatar replaces only the Account icon; on any load failure it falls
  // back to the generic icon so a broken image is never shown.
  const showAvatar = Boolean(profilePhotoUrl) && !avatarFailed;
  const utilityNav = isAdmin ? null : (
    <Link
      href={accountHref}
      className={`nav-item${accountActive ? " is-active" : ""}`}
      aria-current={accountActive ? "page" : undefined}
      title={collapsed ? "Account" : undefined}
    >
      {showAvatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={profilePhotoUrl ?? ""}
          alt=""
          aria-hidden="true"
          className="nav-avatar"
          referrerPolicy="no-referrer"
          onError={() => setAvatarFailed(true)}
        />
      ) : (
        <CircleUserRound aria-hidden="true" />
      )}
      <span>Account</span>
    </Link>
  );

  return (
    <aside className={`sidebar${collapsed ? " is-collapsed" : ""}`}>
      <div className="sidebar-top">
        <div className="brand">
          <div className="brand-mark">
            <SendloomLogo />
          </div>
          <div className="brand-copy">
            <h1>
              <BrandText>Sendloom</BrandText>
            </h1>
            <p className="muted">{isAdmin ? "Command center" : "Lists, templates, and sequences in one place."}</p>
          </div>
        </div>
        <button
          className="sidebar-toggle"
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Open sidebar" : "Close sidebar"}
          title={collapsed ? "Open sidebar" : "Close sidebar"}
        >
          {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
        </button>
      </div>

      {isAdmin && (
        <div className="nav-section-header">
          <ShieldUser aria-hidden="true" />
          <span>Admin</span>
        </div>
      )}

      <nav
        className="nav"
        aria-label={isAdmin ? "Admin navigation" : "Main navigation"}
        onKeyDown={(event) => {
          if (event.key === "Escape" && analysisOpen && analysisToggle.current) {
            setAnalysisOpen(false);
            analysisToggle.current.focus();
          }
        }}
      >
        {items.map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          const heading = item.section && !collapsed ? (
            <h2 className="nav-group-title">{item.section}</h2>
          ) : null;

          const isAnalysis = String(item.href) === "/analysis";

          if (isAnalysis && !collapsed) {
            return (
              <Fragment key={item.href}>
                {heading}
                <button
                  ref={analysisToggle}
                  className={`nav-item nav-analysis-toggle${active ? " is-active" : ""}`}
                  type="button"
                  onClick={() => setAnalysisOpen((current) => !current)}
                  aria-expanded={analysisOpen}
                  aria-controls={ANALYSIS_NAVIGATION_ID}
                >
                  <Icon aria-hidden="true" />
                  <span>{item.label}</span>
                  <span className="nav-analysis-back">
                    <ArrowLeft aria-hidden="true" />
                    Back to menu
                  </span>
                  <ChevronDown
                    className={`nav-analysis-chevron${analysisOpen ? " is-open" : ""}`}
                    aria-hidden="true"
                  />
                </button>
                <div
                  id={ANALYSIS_NAVIGATION_ID}
                  className="nav-submenu"
                  aria-label="Analysis navigation"
                  hidden={!analysisOpen}
                >
                  <h2 className="nav-analysis-heading">Analysis</h2>
                  {analysisItems.map((analysisItem) => {
                    const ReportIcon = analysisItem.icon;
                    const childActive = pathname === analysisItem.href;
                    return (
                      <Link
                        key={analysisItem.href}
                        href={analysisItem.href}
                        className={`nav-submenu-item${childActive ? " is-active" : ""}`}
                        aria-current={childActive ? "page" : undefined}
                      >
                        <span aria-hidden="true" />
                        <ReportIcon aria-hidden="true" />
                        {analysisItem.label}
                      </Link>
                    );
                  })}
                </div>
              </Fragment>
            );
          }

          return (
            <Fragment key={item.href}>
              {heading}
              <Link
                href={item.href}
                className={`nav-item${active ? " is-active" : ""}`}
                aria-current={active && !isAnalysis ? "page" : undefined}
                title={collapsed ? item.label : undefined}
              >
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            </Fragment>
          );
        })}
      </nav>
      <SessionControls collapsed={collapsed} utilityNav={utilityNav} />
    </aside>
  );
}
