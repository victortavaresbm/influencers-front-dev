"use client"
import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { MockUser } from "@/lib/mock-data/users"
import type { CreatorRegistration } from "@/lib/api/creator-registration"
import type { AdminAccess } from "@/lib/api/admin"
import { AUTH_STORE_VERSION, migrateAuthState } from "@/lib/auth/migrate"

// Holds the signed-in real account, mirrored from Clerk by ClerkBridge.
interface AuthState {
  user: MockUser | null
  // The real account's Creator registration: undefined until loaded, null
  // before the consents step. Read fresh after each login, never stored.
  creatorRegistration?: CreatorRegistration | null
  // Whether the real account is a Platform Admin: undefined until checked.
  // Read fresh after each login, never stored.
  adminAccess?: AdminAccess
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      logout: () => set({ user: null, creatorRegistration: undefined, adminAccess: undefined }),
    }),
    {
      name: "wesell-auth",
      version: AUTH_STORE_VERSION,
      migrate: (persisted) => migrateAuthState(persisted) as AuthState,
      partialize: (state) => ({ user: state.user }),
    }
  )
)
