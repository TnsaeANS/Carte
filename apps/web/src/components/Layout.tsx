import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { api } from "../api/client";
import { useMe, useUnreadCount } from "../api/hooks";

function ThemeToggle() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? "light");
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
    setTheme(next);
  };
  return (
    <button className="nav-link as-button" onClick={toggle}>
      {theme === "dark" ? "☀️ Light mode" : "🌙 Dark mode"}
    </button>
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
          🃏 TradeCards
        </NavLink>
        <nav>
          <NavLink to="/" end className="nav-link">
            Browse
          </NavLink>
          {me && (
            <>
              <NavLink to="/hand" className="nav-link">
                My hand
              </NavLink>
              <NavLink to="/trades" className="nav-link">
                Trades
              </NavLink>
              <NavLink to="/notifications" className="nav-link">
                Notifications {unread && unread.count > 0 ? <span className="pill">{unread.count}</span> : null}
              </NavLink>
              <NavLink to={`/users/${me.id}`} className="nav-link">
                My profile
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
        <Outlet />
      </main>
    </div>
  );
}
