import type { ReactNode } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { useMe } from "../api/hooks";
import { usePopup } from "./popup";

/** Logged out: a pop-out swaps to the log-in pop-out; a page shows a prompt that opens it. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { data: me, isLoading } = useMe();
  const location = useLocation();
  const popup = usePopup();
  if (isLoading) return <p className="muted">Loading…</p>;
  if (me) return <>{children}</>;
  if (popup) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return (
    <div className="panel login-prompt">
      <h1>Log in to see this</h1>
      <p className="muted">You’ll come straight back here.</p>
      <div className="row">
        <Link className="btn primary" to="/login">
          Log in
        </Link>
        <Link className="btn" to="/register">
          Sign up
        </Link>
      </div>
    </div>
  );
}
