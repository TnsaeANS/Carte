import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { Layout } from "./components/Layout";
import { RequireAuth } from "./components/RequireAuth";
import { LoginPage, RegisterPage } from "./pages/AuthPages";
import { HomePage } from "./pages/HomePage";
import { ItemFormPage } from "./pages/ItemFormPage";
import { InventoryPage } from "./pages/InventoryPage";
import { ItemPage } from "./pages/ItemPage";
import { NewTradePage } from "./pages/NewTradePage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { SettingsPage } from "./pages/SettingsPage";
import { TradePage } from "./pages/TradePage";
import { TradesPage } from "./pages/TradesPage";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } },
});

const authed = (el: React.ReactNode) => <RequireAuth>{el}</RequireAuth>;

// Add new pages here.
const router = createBrowserRouter([
  {
    // The homepage has its own top bar (menu dropdown) instead of the sidebar.
    path: "/",
    element: <HomePage />,
  },
  {
    element: <Layout />,
    children: [
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <RegisterPage /> },
      { path: "/items/:id", element: <ItemPage /> },
      { path: "/users/:id", element: <ProfilePage /> },
      { path: "/inventory", element: authed(<InventoryPage />) },
      { path: "/inventory/new", element: authed(<ItemFormPage />) },
      { path: "/inventory/:id/edit", element: authed(<ItemFormPage />) },
      { path: "/hand", element: <Navigate to="/inventory" replace /> },
      { path: "/trades", element: authed(<TradesPage />) },
      { path: "/trades/new", element: authed(<NewTradePage />) },
      { path: "/trades/:id", element: authed(<TradePage />) },
      { path: "/notifications", element: authed(<NotificationsPage />) },
      { path: "/settings", element: authed(<SettingsPage />) },
      { path: "*", element: <p className="muted">Page not found.</p> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
