// Homepage header: a "Menu" dropdown on the left (instead of a row of nav links), the logo in the middle,
// and the main account action on the right.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { api } from "../api/client";
import { useMe, useTrades, useUnreadCount } from "../api/hooks";
import { initials, statusLabel } from "../lib/format";
import { Logo, ThemeToggle } from "./Layout";

function MenuDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const { data: me } = useMe();
  const { data: unread } = useUnreadCount(!!me);
  const { data: trades } = useTrades("active", !!me);
  const qc = useQueryClient();
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      qc.clear();
      setOpen(false);
    },
  });

  // Close on navigation, outside click and Escape.
  useEffect(() => setOpen(false), [location.pathname, location.hash]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = me ? [...(trades ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : [];

  return (
    <div className="menu" ref={ref}>
      <button className="menu-btn" aria-expanded={open} aria-controls="home-menu" onClick={() => setOpen(!open)}>
        Menu
        <svg className={`caret ${open ? "" : "closed-down"}`} viewBox="0 0 8 8" width="12" height="12" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
          <path d="M0 2h8v1H7v1H6v1H5v1H3V5H2V4H1V3H0z" />
        </svg>
      </button>
      {open && (
        <nav id="home-menu" className="menu-panel pop" aria-label="Main">
          <a href="#how" className="menu-link" onClick={() => setOpen(false)}>
            How it works
          </a>
          <a href="#browse" className="menu-link" onClick={() => setOpen(false)}>
            Browse
          </a>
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
              <Link to="/notifications" className="menu-link">
                <span className="grow">Notifications</span>
                {unread && unread.count > 0 && <span className="pill">{unread.count}</span>}
              </Link>
              <Link to={`/users/${me.id}`} className="menu-link">
                Profile
              </Link>
              <Link to="/settings" className="menu-link">
                Settings
              </Link>
              <hr />
              <ThemeToggle className="menu-link as-button" />
              <button className="menu-link as-button" onClick={() => logout.mutate()}>
                Log out ({me.displayName})
              </button>
            </>
          ) : (
            <>
              <hr />
              <Link to="/login" className="menu-link">
                Log in
              </Link>
              <Link to="/register" className="menu-link">
                Sign up
              </Link>
              <ThemeToggle className="menu-link as-button" />
            </>
          )}
        </nav>
      )}
    </div>
  );
}

export function TopBar() {
  const { data: me } = useMe();
  return (
    <header className="topbar">
      <MenuDropdown />
      <Link to="/" className="topbar-brand">
        <Logo size={26} /> Carte
      </Link>
      <div className="topbar-right">
        {me ? (
          <>
            <Link to="/inventory/new" className="btn primary small">
              + Add item
            </Link>
            <Link to={`/users/${me.id}`} className="initials lg" aria-label="Your profile" style={{ textDecoration: "none" }}>
              {initials(me.displayName)}
            </Link>
          </>
        ) : (
          <Link to="/login" className="btn accent">
            Log in
          </Link>
        )}
      </div>
    </header>
  );
}
