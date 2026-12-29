"use client"
import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { BrandStatus, CoinOffer, CoinOfferKind, CoinPrice, ModuleKey, TermsVersion } from "@/lib/api/admin"

// What the Admin created or picked from this browser. The gateway lists the
// Marcas but not the offers, so this registry is how the panel remembers ids
// (Marca, offer) for the next action. It is a convenience, never the source of truth: a Marca
// created elsewhere is added by id.
export interface RegistryBrand {
  id: string
  name: string
  address: string
  ownerEmail: string
  plan: string
  modules: ModuleKey[]
  suspended: boolean
  // Absent on a released Marca the Admin created and then picked from the list.
  leadStatus?: BrandStatus
  createdAt: string
}

export interface RegistryAgency {
  id: string
  name: string
  memberEmail: string
  createdAt: string
}

export interface RegistryAccount {
  id: string
  email: string
  name: string
  createdAt: string
}

export interface RegistryInvitation {
  id: string
  brandId: string
  email: string
  role: "owner" | "manager"
  createdAt: string
}

export type RegistryOffer = CoinOffer & { kind: CoinOfferKind }

interface AdminRegistry {
  brands: RegistryBrand[]
  agencies: RegistryAgency[]
  accounts: RegistryAccount[]
  invitations: RegistryInvitation[]
  offers: RegistryOffer[]
  coinPrices: CoinPrice[]
  terms: TermsVersion[]
  saveBrand: (brand: Omit<RegistryBrand, "createdAt"> & { createdAt?: string }) => void
  patchBrand: (id: string, patch: Partial<RegistryBrand>) => void
  forgetBrand: (id: string) => void
  addAgency: (agency: Omit<RegistryAgency, "createdAt">) => void
  addAccount: (account: Omit<RegistryAccount, "createdAt">) => void
  addInvitation: (invitation: Omit<RegistryInvitation, "createdAt">) => void
  saveOffer: (offer: RegistryOffer) => void
  saveCoinPrice: (price: CoinPrice) => void
  addTerms: (terms: TermsVersion) => void
  clear: () => void
}

const EMPTY = { brands: [], agencies: [], accounts: [], invitations: [], offers: [], coinPrices: [], terms: [] }

const now = () => new Date().toISOString()

// Newest first; a record with the same key replaces the old one.
function upsert<T>(list: T[], item: T, same: (a: T) => boolean) {
  return [item, ...list.filter((existing) => !same(existing))]
}

export const useAdminRegistry = create<AdminRegistry>()(
  persist(
    (set) => ({
      ...EMPTY,
      saveBrand: (brand) =>
        set((s) => {
          const id = brand.id.toLowerCase()
          const previous = s.brands.find((b) => b.id === id)
          const next = { ...previous, ...brand, id, createdAt: brand.createdAt ?? previous?.createdAt ?? now() }
          return { brands: upsert(s.brands, next, (b) => b.id === id) }
        }),
      patchBrand: (id, patch) =>
        set((s) => ({ brands: s.brands.map((b) => (b.id === id.toLowerCase() ? { ...b, ...patch, id: b.id } : b)) })),
      forgetBrand: (id) => set((s) => ({ brands: s.brands.filter((b) => b.id !== id.toLowerCase()) })),
      addAgency: (agency) => set((s) => ({ agencies: upsert(s.agencies, { ...agency, createdAt: now() }, (a) => a.id === agency.id) })),
      addAccount: (account) => set((s) => ({ accounts: upsert(s.accounts, { ...account, createdAt: now() }, (a) => a.id === account.id) })),
      addInvitation: (invitation) =>
        set((s) => ({ invitations: upsert(s.invitations, { ...invitation, createdAt: now() }, (i) => i.id === invitation.id) })),
      saveOffer: (offer) => set((s) => ({ offers: upsert(s.offers, offer, (o) => o.offerId === offer.offerId) })),
      saveCoinPrice: (price) => set((s) => ({ coinPrices: upsert(s.coinPrices, price, (p) => p.action === price.action) })),
      addTerms: (terms) => set((s) => ({ terms: upsert(s.terms, terms, (t) => t.version === terms.version) })),
      clear: () => set(EMPTY),
    }),
    { name: "wesell-admin-registry", version: 1 }
  )
)
