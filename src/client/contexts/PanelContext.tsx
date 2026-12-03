import React, { createContext, useContext, useState } from "react";
import type { PanelType } from "@shared/schemas";

interface PanelContextValue {
  panel: PanelType;
  setPanel: (panel: PanelType) => void;
}

const PanelContext = createContext<PanelContextValue | null>(null);

export function PanelProvider({ children }: { children: React.ReactNode }) {
  const [panel, setPanel] = useState<PanelType>("me");

  return (
    <PanelContext.Provider value={{ panel, setPanel }}>
      {children}
    </PanelContext.Provider>
  );
}

export function usePanel() {
  const ctx = useContext(PanelContext);
  if (!ctx) throw new Error("usePanel deve ser usado dentro de PanelProvider");
  return ctx;
}

export function useOptionalPanel(): PanelContextValue {
  const ctx = useContext(PanelContext);
  return ctx ?? { panel: "me", setPanel: () => {} };
}
