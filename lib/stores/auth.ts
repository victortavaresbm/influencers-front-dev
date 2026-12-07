"use client"
import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { MockUser } from "@/lib/mock-data/users"
import type { CreatorRegistration } from "@/lib/api/creator-registration"
import { AUTH_STORE_VERSION, migrateAuthState } from "@/lib/auth/migrate"

// Holds the signed-in real account, mirrored from Clerk by ClerkBridge.
interface AuthState {
  user: MockUser | null
  // The real account's Creator registration: undefined until loaded, null
  // before the consents step. Read fresh after each login, never stored.
  creatorRegistration?: CreatorRegistration | null
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      logout: () => set({ user: null, creatorRegistration: undefined }),
    }),
    {
      name: "wesell-auth",
      version: AUTH_STORE_VERSION,
      migrate: (persisted) => migrateAuthState(persisted) as AuthState,
      partialize: (state) => ({ user: state.user }),
    }
  )
)
