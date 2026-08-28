"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "DRILLING_ENGINEER" | "GEOLOGIST" | "VIEWER";
  organization?: string;
  jobTitle?: string | null;
}

interface AppState {
  user: SessionUser | null;
  setUser: (u: SessionUser | null) => void;

  currentFieldId: string | null;
  setCurrentField: (id: string | null) => void;

  plannedWellCode: string;
  setPlannedWellCode: (c: string) => void;

  units: "METRIC" | "IMPERIAL";
  setUnits: (u: "METRIC" | "IMPERIAL") => void;

  assistantOpen: boolean;
  setAssistantOpen: (v: boolean) => void;

  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      user: null,
      setUser: (user) => set({ user }),
      currentFieldId: null,
      setCurrentField: (currentFieldId) => set({ currentFieldId }),
      plannedWellCode: "BARMER-P501",
      setPlannedWellCode: (plannedWellCode) => set({ plannedWellCode }),
      units: "METRIC",
      setUnits: (units) => set({ units }),
      assistantOpen: false,
      setAssistantOpen: (assistantOpen) => set({ assistantOpen }),
      searchOpen: false,
      setSearchOpen: (searchOpen) => set({ searchOpen }),
    }),
    {
      name: "nwis-app",
      partialize: (s) => ({ currentFieldId: s.currentFieldId, plannedWellCode: s.plannedWellCode, units: s.units }),
    },
  ),
);
