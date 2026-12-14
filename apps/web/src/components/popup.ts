import { createContext, useContext } from "react";

/** Set for anything rendered inside a routed pop-out (see App.tsx); null on a normal page. */
export const PopupContext = createContext<{ close: () => void; /** Path of the page behind. */ page: string } | null>(null);
export const usePopup = () => useContext(PopupContext);
