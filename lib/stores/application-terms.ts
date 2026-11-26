"use client"

import { create } from "zustand"
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware"
import { acceptanceKey } from "@/lib/application-terms"

const serverStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
}

interface ApplicationTermsState {
  markdownByOrg: Record<string, string>
  acceptedByKey: Record<string, true>
  setMarkdown: (organizationId: string, markdown: string) => void
  accept: (actorId: string, organizationId: string, markdown: string) => void
}

export const useApplicationTermsStore = create<ApplicationTermsState>()(
  persist(
    (set) => ({
      markdownByOrg: {},
      acceptedByKey: {},
      setMarkdown: (organizationId, markdown) =>
        set((state) => ({
          markdownByOrg: { ...state.markdownByOrg, [organizationId]: markdown },
        })),
      accept: (actorId, organizationId, markdown) => {
        if (!markdown.trim()) return
        const key = acceptanceKey(actorId, organizationId, markdown)
        set((state) => ({
          acceptedByKey: { ...state.acceptedByKey, [key]: true },
        }))
      },
    }),
    {
      name: "wesell-application-terms",
      skipHydration: typeof window === "undefined",
      storage: createJSONStorage(() => (typeof window === "undefined" ? serverStorage : window.localStorage)),
    },
  ),
)
