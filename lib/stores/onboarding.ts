"use client"
import { create } from "zustand"
import { persist } from "zustand/middleware"

export type AccountType = "creator" | "brand" | "consultancy"
export type SocialNetwork = "instagram" | "tiktok" | "youtube"

export const SOCIAL_NETWORKS: SocialNetwork[] = ["instagram", "tiktok", "youtube"]

export interface OnboardingAddress {
  cep: string
  street: string
  number: string
  district: string
  city: string
  state: string
}

// What the onboarding keeps per account. CPF is collected in the wizard but
// NEVER stored here: it is sensitive data that belongs to the `finance` service
// (GUIDELINES: CPF only in finance, never in Clerk), and there is no endpoint
// for it yet. It stays in the wizard's local state and is discarded on finish.
// The brand's own data. CNPJ is collected in the wizard but, like CPF, is
// sensitive (GUIDELINES) and never stored here — it stays in local state.
export interface OnboardingBrand {
  name: string
  website: string
  segment: string
}

export interface OnboardingRecord {
  accountType: AccountType
  // For a brand this is the responsible person; for a creator, the creator.
  fullName: string
  phone: string
  address: OnboardingAddress
  // Declared @ by network (without the leading @), like identity's Apply.handles.
  handles: Partial<Record<SocialNetwork, string>>
  // Networks the account opted in to connect (real opt-in is an OAuth with
  // social-listening; mocked until that endpoint is wired for the creator).
  optIns: SocialNetwork[]
  // Present only for accountType "brand".
  brand?: OnboardingBrand
  completedAt: string
}

interface OnboardingState {
  // Keyed by the account's id (the auth store's clerk:-prefixed id).
  records: Record<string, OnboardingRecord>
  complete: (accountId: string, record: OnboardingRecord) => void
  reset: (accountId: string) => void
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      records: {},
      complete: (accountId, record) => set((state) => ({ records: { ...state.records, [accountId]: record } })),
      reset: (accountId) =>
        set((state) => {
          const next = { ...state.records }
          delete next[accountId]
          return { records: next }
        }),
    }),
    { name: "wesell-onboarding" }
  )
)

export function isOnboarded(records: Record<string, OnboardingRecord>, accountId: string | undefined) {
  return Boolean(accountId && records[accountId])
}
