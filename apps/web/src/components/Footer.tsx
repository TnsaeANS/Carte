// The footer at the bottom of every page. Only link to pages that exist.
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useMe } from "../api/hooks";
import { Logo } from "./TopBar";

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <nav className="footer-col" aria-label={title}>
      <div className="footer-heading">{title}</div>
      {children}
    </nav>
  );
}

export function Footer() {
  const { data: me } = useMe();
  return (
    <footer className="site-footer">
      <svg className="footer-edge" viewBox="0 0 1440 40" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0V12C180 30 420 38 720 32s560-22 720-10V0z" />
      </svg>
      <div className="footer-inner">
        <div className="footer-about">
          <Link to="/" className="footer-brand">
            <Logo size={26} /> Carte
          </Link>
          <p>Trade the things you have for what you want.</p>
        </div>
        <Column title="Explore">
          <Link to="/#browse">Browse cards</Link>
          <Link to="/#how">How it works</Link>
        </Column>
        {me ? (
          <Column title="Your table">
            <Link to="/inventory">Inventory</Link>
            <Link to="/trades">Trades</Link>
            <Link to="/settings">Settings</Link>
          </Column>
        ) : (
          <Column title="Account">
            <Link to="/login">Log in</Link>
            <Link to="/register">Sign up</Link>
          </Column>
        )}
      </div>
      <div className="footer-base">© {new Date().getFullYear()} Carte</div>
    </footer>
  );
}
