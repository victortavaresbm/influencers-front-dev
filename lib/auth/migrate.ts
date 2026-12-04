import { REAL_USER_PREFIX } from "../api/clerk"
import type { MockUser } from "../mock-data/users"

export const AUTH_STORE_VERSION = 1

export interface PersistedAuth {
  user: MockUser | null
}

// Version 0 kept the demo accounts (with passwords) and could hold a demo
// user. Only a real account survives; the rest is dropped once.
export function migrateAuthState(persisted: unknown): PersistedAuth {
  const user = (persisted as { user?: MockUser | null } | null)?.user ?? null
  const real = typeof user?.id === "string" && user.id.startsWith(REAL_USER_PREFIX)
  return { user: real ? user : null }
}
