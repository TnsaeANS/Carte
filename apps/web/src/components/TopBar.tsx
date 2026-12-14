// The one navigation bar, on every page: the logo in the middle, account actions and the Menu dropdown on the right.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { api } from "../api/client";
import { keys, useMe, useTrades, useUnreadCount } from "../api/hooks";
import { initials, statusLabel } from "../lib/format";
import { Caret, useDismiss } from "./Select";

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 8 8" width={size} height={size} fill="currentColor" fillRule="evenodd" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M1 0h5v1h1v7H1z M2 1h4v1h0v5H2z M3 2h2v1H3z M3 5h2v1H3z" />
    </svg>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? "light");
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
    setTheme(next);
  };
  return (
    <button className="menu-link as-button" onClick={toggle}>
      {theme === "dark" ? "Light mode" : "Dark mode"}
    </button>
  );
}

/** Opens the notifications pop-out; the badge counts unread ones. */
function NotificationsButton() {
  const { data } = useUnreadCount(true);
  const unread = data?.count ?? 0;
  return (
    <Link to="/notifications" className="bell-btn" title="Notifications" aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}>
      <svg viewBox="0 0 8 8" width="22" height="22" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
        <path d="M3 0h2v1H3z M2 1h4v1H2z M1 2h6v3H1z M0 5h8v1H0z M3 7h2v1H3z" />
      </svg>
      {unread > 0 && <span className="pill">{unread > 99 ? "99+" : unread}</span>}
    </Link>
  );
}

function MenuDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const { data: me } = useMe();
  const { data: trades } = useTrades("active", !!me);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      // Drop everything that belonged to this account; public listings can stay.
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "listings" });
      qc.setQueryData(keys.me, null);
      setOpen(false);
      navigate("/");
    },
  });

  // Close on navigation, outside click and Escape.
  useEffect(() => setOpen(false), [location.pathname, location.hash]);
  useDismiss(ref, open, () => setOpen(false));

  const active = me ? [...(trades ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : [];

  return (
    <div className="menu" ref={ref}>
      <button className="menu-btn" aria-expanded={open} aria-controls="home-menu" onClick={() => setOpen(!open)}>
        Menu
        <Caret />
      </button>
      {open && (
        <nav id="home-menu" className="menu-panel pop" aria-label="Main">
          {me ? (
            <>
              <Link to="/inventory" className="menu-link">
                Inventory
              </Link>
              <Link to="/trades" className="menu-link">
                <span className="grow">Trades</span>
                {active.length > 0 && <span className="pill">{active.length}</span>}
              </Link>
              {active.map((t) => {
                const them = t.proposer.id === me.id ? t.recipient : t.proposer;
                return (
                  <Link key={t.id} to={`/trades/${t.id}`} className="menu-link sub">
                    <span className="initials">{initials(them.displayName)}</span>
                    <span className="who">
                      <span className="px">{them.displayName}</span>
                      <small>{statusLabel[t.status]}</small>
                    </span>
                  </Link>
                );
              })}
              <Link to={`/users/${me.id}`} className="menu-link">
                Profile
              </Link>
              <Link to="/settings" className="menu-link">
                Settings
              </Link>
              <hr />
              <ThemeToggle />
              <button className="menu-link as-button" onClick={() => logout.mutate()}>
                Log out ({me.displayName})
              </button>
            </>
          ) : (
            <ThemeToggle />
          )}
        </nav>
      )}
    </div>
  );
}

/** `curved` gives pages without the landing hero the same rolling bottom edge. */
export function TopBar({ curved }: { curved: boolean }) {
  const { data: me } = useMe();
  return (
    <header className={`topbar ${curved ? "curved" : ""}`}>
      <Link to="/" className="topbar-brand">
        <Logo size={44} /> Carte
      </Link>
      <div className="topbar-right">
        {me ? (
          <>
            <Link to="/inventory/new" className="btn primary topbar-add" aria-label="Add item">
              <svg viewBox="0 0 8 8" width="16" height="16" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
                <path d="M3 0h2v8H3z M0 3h8v2H0z" />
              </svg>
              <span>Add item</span>
            </Link>
            <NotificationsButton />
            <Link to={`/users/${me.id}`} className="initials lg" aria-label="Your profile" style={{ textDecoration: "none" }}>
              {initials(me.displayName)}
            </Link>
          </>
        ) : (
          <Link to="/login" className="btn accent">
            Log in
          </Link>
        )}
        <MenuDropdown />
      </div>
      {curved && (
        <svg className="topbar-edge" viewBox="0 0 1440 40" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 40V28C180 10 420 2 720 8s560 22 720 10v22z" />
        </svg>
      )}
    </header>
  );
}
