"use client"

import { create } from "zustand"

export type PixType = "cpf" | "cnpj" | "email" | "phone" | "random"

export interface PayoutAccount {
  pixType: PixType
  pixKey: string
  holder: string
  document: string
}

interface CreatorPayoutState {
  accounts: Record<string, PayoutAccount>
  saveAccount: (creatorId: string, account: PayoutAccount) => void
}

export const useCreatorPayoutStore = create<CreatorPayoutState>()((set) => ({
  accounts: {},
  saveAccount: (creatorId, account) =>
    set((state) => ({ accounts: { ...state.accounts, [creatorId]: account } })),
}))
