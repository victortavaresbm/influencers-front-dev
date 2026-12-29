"use client"
import { create } from "zustand"
import { persist } from "zustand/middleware"
import { ApiError, meContext, setSuspensionListener } from "@/lib/api/client"
import { loadLeadStatus, type BrandLeadStatus } from "@/lib/api/lead-status"
import { loadMemberships, markSuspended, pickMarca, type MyBrand, type MyInvitation } from "@/lib/api/me"
import { brandAccess, type BrandAccess } from "@/lib/brand-access"

// The real account's Marcas, loaded from the identity after login. Only the
// last used Marca is kept in the browser, as a preference: the active one is
// always checked against the list.
type Status = "idle" | "loading" | "ready" | "error"

// The active Marca's lead status. null status: the load failed, so the screen
// locks nothing and the gateway still refuses what the Plano does not allow.
export interface MarcaLead {
  brandId: string
  status: BrandLeadStatus | null
}

interface MarcaState {
  status: Status
  // The last load failure, kept to show why the panel did not open.
  error: unknown
  brands: MyBrand[]
  invitations: MyInvitation[]
  marcaId: string | null
  lastUsed: string | null
  lead: MarcaLead | null
  loading: () => void
  failed: (error: unknown) => void
  loaded: (brands: MyBrand[], invitations: MyInvitation[]) => void
  select: (id: string) => boolean
  leadLoaded: (lead: MarcaLead) => void
  suspend: (marcaId: string) => void
  reset: () => void
}

export const useMarcaStore = create<MarcaState>()(
  persist(
    (set, get) => ({
      status: "idle",
      error: null,
      brands: [],
      invitations: [],
      marcaId: null,
      lastUsed: null,
      lead: null,
      loading: () => set({ status: "loading", error: null }),
      failed: (error) => set({ status: "error", error }),
      loaded: (brands, invitations) => {
        const marcaId = pickMarca(brands, get().lastUsed)
        set({ status: "ready", brands, invitations, marcaId, lastUsed: marcaId ?? get().lastUsed })
      },
      select: (id) => {
        const next = id.toLowerCase()
        if (!get().brands.some((brand) => brand.id.toLowerCase() === next)) return false
        set({ marcaId: next, lastUsed: next })
        return true
      },
      leadLoaded: (lead) => set({ lead }),
      suspend: (marcaId) => set({ brands: markSuspended(get().brands, marcaId) }),
      reset: () => set({ status: "idle", error: null, brands: [], invitations: [], marcaId: null, lead: null }),
    }),
    { name: "wesell-marca", partialize: (state) => ({ lastUsed: state.lastUsed }) }
  )
)

// A Marca suspended while in use: any call may be the first to say so.
setSuspensionListener((marcaId) => useMarcaStore.getState().suspend(marcaId))

export function useActiveBrand() {
  return useMarcaStore((state) => state.brands.find((brand) => brand.id.toLowerCase() === state.marcaId) ?? null)
}

// The lead status of the active Marca, once loaded for it.
export function useMarcaLead(): BrandLeadStatus | null {
  return useMarcaStore((state) => (state.lead && state.lead.brandId === state.marcaId ? state.lead.status : null))
}

// True while a real account's active Marca has no lead status loaded yet.
export function useMarcaLeadPending() {
  return useMarcaStore((state) => state.marcaId !== null && state.lead?.brandId !== state.marcaId)
}

export function useBrandAccess(): BrandAccess {
  const brand = useActiveBrand()
  const lead = useMarcaLead()
  return brandAccess(lead?.status, brand?.modules ?? [], brand?.suspended)
}

// refreshMemberships reloads the real account's Marcas and invitations. The
// me class needs only the token.
export async function refreshMemberships(getToken: () => Promise<string | null>) {
  const store = useMarcaStore.getState()
  store.loading()
  try {
    const { brands, invitations } = await loadMemberships(await meContext(getToken))
    useMarcaStore.getState().loaded(brands, invitations)
  } catch (err) {
    console.error("[marca] could not load the account's Marcas", err)
    useMarcaStore.getState().failed(err instanceof ApiError ? err : new ApiError(0, "unexpected_error"))
  }
}

// refreshLeadStatus loads where the Marca stands between sign-up and release.
export async function refreshLeadStatus(getToken: () => Promise<string | null>, marcaId: string) {
  let status: BrandLeadStatus | null = null
  try {
    status = await loadLeadStatus({ ...(await meContext(getToken)), marcaId })
  } catch (err) {
    console.error("[marca] could not load the Marca's lead status", err)
  }
  useMarcaStore.getState().leadLoaded({ brandId: marcaId, status })
}
