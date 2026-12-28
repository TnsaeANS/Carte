// Routing. Home, Inventory and Trades are pages. Everything else is a pop-out that opens, centred,
// over whichever page you were on. Pop-outs have real URLs, so links, refresh and Back all work.
import { useEffect, useRef, type ReactNode } from "react";
import { matchPath, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType, type Location } from "react-router";
import { Dialog } from "./components/Dialog";
import { Footer } from "./components/Footer";
import { PopupContext } from "./components/popup";
import { RequireAuth } from "./components/RequireAuth";
import { TopBar } from "./components/TopBar";
import { LoginPage, RegisterPage } from "./pages/AuthPages";
import { HomePage } from "./pages/HomePage";
import { InventoryPage } from "./pages/InventoryPage";
import { ItemFormPage } from "./pages/ItemFormPage";
import { ItemPage } from "./pages/ItemPage";
import { NewTradePage } from "./pages/NewTradePage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { SettingsPage } from "./pages/SettingsPage";
import { TradePage } from "./pages/TradePage";
import { TradesPage } from "./pages/TradesPage";

const authed = (el: ReactNode) => <RequireAuth>{el}</RequireAuth>;

// Add new pop-outs here.
const POPUPS: { path: string; title: string; wide?: boolean; element: ReactNode }[] = [
  { path: "/login", title: "Log in", element: <LoginPage /> },
  { path: "/register", title: "Sign up", element: <RegisterPage /> },
  { path: "/notifications", title: "Notifications", element: authed(<NotificationsPage />) },
  { path: "/settings", title: "Settings", element: authed(<SettingsPage />) },
  { path: "/users/:id", title: "Profile", wide: true, element: <ProfilePage /> },
  { path: "/items/:id", title: "Item", wide: true, element: <ItemPage /> },
  { path: "/inventory/new", title: "Add item", element: authed(<ItemFormPage />) },
  { path: "/inventory/:id/edit", title: "Edit item", element: authed(<ItemFormPage />) },
];

// Add new pages here.
function Pages({ location }: { location: Location }) {
  return (
    <Routes location={location}>
      <Route path="/" element={<HomePage />} />
      <Route path="/inventory" element={<main className="page">{authed(<InventoryPage />)}</main>} />
      <Route path="/hand" element={<Navigate to="/inventory" replace />} />
      <Route path="/trades" element={<main className="page slim">{authed(<TradesPage />)}</main>} />
      <Route path="/trades/new" element={<main className="page">{authed(<NewTradePage />)}</main>} />
      <Route path="/trades/:id" element={<main className="page">{authed(<TradePage />)}</main>} />
      <Route path="*" element={<main className="page muted">Page not found.</main>} />
    </Routes>
  );
}

const HOME: Location = { pathname: "/", search: "", hash: "", state: null, key: "home" };
/** React Router keeps each history entry's position here. */
const historyIndex = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;

export function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const popup = POPUPS.find((p) => matchPath(p.path, location.pathname));

  // The page behind the pop-out: the last real page shown, or home if a pop-out's link was opened directly.
  const behind = useRef<{ location: Location; index: number } | null>(null);
  if (!popup) behind.current = { location, index: historyIndex() };
  const page = behind.current?.location ?? HOME;

  const close = () => {
    const steps = behind.current ? behind.current.index - historyIndex() : 0;
    // Step back to the page so Back doesn't reopen the pop-out.
    if (steps < 0) navigate(steps);
    else navigate(page, { replace: true });
  };

  useEffect(() => {
    if (navigationType !== "POP" && !page.hash) window.scrollTo(0, 0);
    // Only when the page itself changes, not when a pop-out opens or a filter updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.pathname]);

  return (
    <>
      <TopBar curved={page.pathname !== "/"} />
      <Pages location={page} />
      <Footer />
      {popup && (
        <PopupContext.Provider value={{ close, page: page.pathname }}>
          <Dialog key={location.pathname} title={popup.title} onClose={close} variant={popup.wide ? "popup wide" : "popup"}>
            <Routes>
              <Route path={popup.path} element={popup.element} />
            </Routes>
          </Dialog>
        </PopupContext.Provider>
      )}
    </>
  );
}
