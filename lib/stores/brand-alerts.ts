"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"

interface BrandAlertsState {
  muted: boolean
  // Requests waiting for a decision in the CRM.
  pending: number
  // Requests that arrived since the bell was last opened.
  unseen: number
  // Grows with each arrival: the open queue reloads on it.
  arrivals: number
  setMuted: (muted: boolean) => void
  setPending: (pending: number) => void
  arrived: (count: number) => void
  seen: () => void
  reset: () => void
}

export const useBrandAlerts = create<BrandAlertsState>()(
  persist(
    (set) => ({
      muted: false,
      pending: 0,
      unseen: 0,
      arrivals: 0,
      setMuted: (muted) => set({ muted }),
      setPending: (pending) => set({ pending }),
      arrived: (count) => set((state) => ({ unseen: state.unseen + count, arrivals: state.arrivals + 1 })),
      seen: () => set({ unseen: 0 }),
      reset: () => set({ pending: 0, unseen: 0 }),
    }),
    { name: "brand-alerts", partialize: ({ muted }) => ({ muted }) }
  )
)
