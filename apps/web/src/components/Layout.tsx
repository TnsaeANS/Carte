import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { TradeListItem } from "@tradecards/shared";
import { useState } from "react";
import { Link, NavLink, Outlet, useMatch, useNavigate } from "react-router";
import { api } from "../api/client";
import { useMe, useTrades, useUnreadCount } from "../api/hooks";
import { initials, statusLabel } from "../lib/format";

export function ThemeToggle({ className = "nav-link as-button" }: { className?: string }) {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? "light");
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
    setTheme(next);
  };
  return (
    <button className={className} onClick={toggle}>
      {theme === "dark" ? "Light mode" : "Dark mode"}
    </button>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 8 8" width={size} height={size} fill="currentColor" fillRule="evenodd" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M1 0h5v1h1v7H1z M2 1h4v1h0v5H2z M3 2h2v1H3z M3 5h2v1H3z" />
    </svg>
  );
}

/** "Trades" with a dropdown of your active trades underneath, so you can jump between them. */
function TradesNav({ myId }: { myId: string }) {
  const [open, setOpen] = useState(() => localStorage.getItem("tradesNavOpen") !== "false");
  const { data: trades } = useTrades("active");
  const current = useMatch("/trades/:id")?.params.id;
  const toggle = () => {
    localStorage.setItem("tradesNavOpen", String(!open));
    setOpen(!open);
  };
  const other = (t: TradeListItem) => (t.proposer.id === myId ? t.recipient : t.proposer);

  return (
    <>
      <div className="row" style={{ gap: 4 }}>
        <NavLink to="/trades" end className="nav-link">
          <span className="grow">Trades</span>
          {trades && trades.length > 0 && <span className="pill">{trades.length}</span>}
        </NavLink>
        <button className="btn link small" style={{ minHeight: 44 }} onClick={toggle} aria-expanded={open} aria-label={open ? "Hide active trades" : "Show active trades"}>
          <svg className={`caret ${open ? "" : "closed"}`} viewBox="0 0 8 8" width="12" height="12" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
            <path d="M0 2h8v1H7v1H6v1H5v1H3V5H2V4H1V3H0z" />
          </svg>
        </button>
      </div>
      {open && (
        <div className="trade-sublist pop">
          {trades?.length === 0 && <span className="empty">No active trades</span>}
          {/* Oldest first, so entries don't jump around every time a trade is updated. */}
          {[...(trades ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((t) => {
            const them = other(t);
            return (
              <Link key={t.id} to={`/trades/${t.id}`} className={`trade-sublink ${t.id === current ? "active" : ""}`} aria-current={t.id === current ? "page" : undefined}>
                <span className="initials">{initials(them.displayName)}</span>
                <span className="who">
                  <span className="px">{them.displayName}</span>
                  <small>{statusLabel[t.status]}</small>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}

export function Layout() {
  const { data: me } = useMe();
  const { data: unread } = useUnreadCount(!!me);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      qc.clear();
      navigate("/");
    },
  });

  return (
    <div className="shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand">
          <Logo /> Carte
        </NavLink>
        {me && (
          <Link to="/inventory/new" className="btn primary add-item-btn">
            <svg viewBox="0 0 8 8" width="14" height="14" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
              <path d="M3 0h2v8H3z M0 3h8v2H0z" />
            </svg>
            Add item
          </Link>
        )}
        <nav aria-label="Main">
          <NavLink to="/" end className="nav-link">
            Browse
          </NavLink>
          {me && (
            <>
              <NavLink to="/inventory" end className="nav-link">
                Inventory
              </NavLink>
              <TradesNav myId={me.id} />
              <NavLink to="/notifications" className="nav-link">
                <span className="grow">Notifications</span>
                {unread && unread.count > 0 ? <span className="pill">{unread.count}</span> : null}
              </NavLink>
              <NavLink to={`/users/${me.id}`} className="nav-link">
                Profile
              </NavLink>
              <NavLink to="/settings" className="nav-link">
                Settings
              </NavLink>
            </>
          )}
        </nav>
        <div className="sidebar-bottom">
          <ThemeToggle />
          {me ? (
            <button className="nav-link as-button" onClick={() => logout.mutate()}>
              Log out ({me.displayName})
            </button>
          ) : (
            <>
              <NavLink to="/login" className="nav-link">
                Log in
              </NavLink>
              <NavLink to="/register" className="nav-link">
                Sign up
              </NavLink>
            </>
          )}
        </div>
      </aside>
      <main className="content">
        <div className="page">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
