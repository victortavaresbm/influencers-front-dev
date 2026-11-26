"use client"

import { create } from "zustand"
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware"

const serverStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
}

export type PlatformNotice = {
  revision: number
  title: string
  body: string
  href: string
  linkLabel: string
}

type PlatformNoticeState = {
  custom: PlatformNotice | null
  dismissedByUser: Record<string, number>
  publish: (input: Omit<PlatformNotice, "revision">) => void
  dismiss: (userId: string, revision: number) => void
}

export const usePlatformNoticeStore = create<PlatformNoticeState>()(
  persist(
    (set) => ({
      custom: null,
      dismissedByUser: {},
      publish: (input) =>
        set((state) => ({
          custom: {
            revision: (state.custom?.revision ?? 0) + 1,
            title: input.title.trim(),
            body: input.body.trim(),
            href: input.href.trim(),
            linkLabel: input.linkLabel.trim(),
          },
        })),
      dismiss: (userId, revision) =>
        set((state) => ({
          dismissedByUser: { ...state.dismissedByUser, [userId]: revision },
        })),
    }),
    {
      name: "wesell-platform-notice",
      skipHydration: true,
      storage: createJSONStorage(() => (typeof window === "undefined" ? serverStorage : window.localStorage)),
      partialize: (state) => ({ custom: state.custom, dismissedByUser: state.dismissedByUser }),
    },
  ),
)
