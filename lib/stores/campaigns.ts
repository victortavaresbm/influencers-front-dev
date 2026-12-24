"use client"
import { create } from "zustand"
import { persist } from "zustand/middleware"
import {
  CAMPAIGNS,
  normalizeMentions,
  type Campaign,
  type CampaignStatus,
  type CampaignVisibility,
  type Participant,
} from "@/lib/mock-data/campaigns"
import type { CompanyResearch } from "@/lib/campaigns/autofill"
import type { SeedingMode, SeedingProduct } from "@/lib/mock-data/seeding"
import type { StoreProduct } from "@/lib/campaigns/store-products"
import type { CampaignScoringRule } from "@/lib/campaigns/scoring-step"
import type { PodiumPosition } from "@/lib/campaigns/podium-step"
import { stepWithoutForm, stepWithPodium } from "@/lib/campaigns/wizard-steps"

export type WizardDraft = Partial<Campaign> & {
  audienceTiers?: string[]
  /** Nichos da campanha no wizard (múltipla escolha); `niche` guarda o resumo em texto. */
  niches?: string[]
  seedingMode?: SeedingMode
  daysToPost?: number
  seedingProducts?: SeedingProduct[]
  // Products picked from the Marca's connected stores (sales service).
  storeProducts?: StoreProduct[]
  // The Campaign's own Regras de pontuação; a Tipo de fato without one
  // inherits the Marca's table.
  scoringRules?: CampaignScoringRule[]
  // The Pódio: positions and their Prêmios; absent = none.
  podium?: PodiumPosition[]
  skippedSteps?: string[]
  inviteIds?: string[]
  reservedId?: string
  /** Id in the gamification service, once the draft was saved there. */
  campaignId?: string
  /** Version the Member has; the next save sends it back. */
  version?: number
  research?: CompanyResearch
  aiAccompaniment?: boolean
  budgetNotApplicable?: boolean
  /** Campanha sem data de fim definida. */
  endDateNotApplicable?: boolean
  /** Candidatura sem data de fechamento definida. */
  applicationEndNotApplicable?: boolean
  /** Modos de comissão selecionados no wizard (percent/fixed podem coexistir; contract é exclusivo). */
  commissionModes?: Array<"percent" | "fixed" | "contract">
  commissionPercent?: number
  commissionFixed?: number
  /** Banner do marketplace: contato ou valor visível. */
  bannerOffer?: "contact" | "show"
  /**
   * Itens da oferta no banner.
   * Comissão % e comissão fixa são mutuamente exclusivas; cachê fixo pode ir junto com uma delas.
   */
  bannerShowItems?: Array<"fixedFee" | "commissionPercent" | "commissionFixed">
  /** @deprecated Preferir bannerShowItems; mantido para rascunhos antigos. */
  bannerOfferKind?: "percent" | "fixed"
}

interface CampaignState {
  campaigns: Campaign[]
  selected: Campaign | null
  wizardStep: number
  wizardDraft: WizardDraft
  selectCampaign: (id: string) => void
  setWizardStep: (step: number) => void
  updateWizardDraft: (data: WizardDraft) => void
  resetWizard: () => void
  createCampaign: (campaign: Campaign) => void
  addParticipant: (campaignId: string, participant: Participant) => void
  setVisibility: (campaignId: string, visibility: CampaignVisibility) => void
  setSuccessTargets: (campaignId: string, successTargets: { metric: string; target: number }[]) => void
  setStatus: (campaignId: string, status: CampaignStatus) => void
  assignTracking: (campaignId: string, creatorId: string, offer: { couponCode?: string; trackingLink?: string }) => void
}

export const useCampaignStore = create<CampaignState>()(
  persist(
    (set, get) => ({
      campaigns: CAMPAIGNS,
      selected: null,
      wizardStep: 0,
      wizardDraft: {},
      selectCampaign: (id) => {
        const camp = get().campaigns.find((c) => c.id === id) ?? null
        set({ selected: camp })
      },
      setWizardStep: (step) => set({ wizardStep: step }),
      updateWizardDraft: (data) =>
        set((s) => ({ wizardDraft: { ...s.wizardDraft, ...data } })),
      resetWizard: () => set({ wizardStep: 0, wizardDraft: {} }),
      createCampaign: (campaign) =>
        set((s) => ({
          campaigns: [...s.campaigns, campaign],
          wizardStep: 0,
          wizardDraft: {},
        })),
      addParticipant: (campaignId, participant) =>
        set((s) => ({
          campaigns: s.campaigns.map((campaign) => {
            if (campaign.id !== campaignId) return campaign
            if (campaign.participants.some((item) => item.creatorId === participant.creatorId)) return campaign
            return { ...campaign, participants: [...campaign.participants, participant] }
          }),
        })),
      setVisibility: (campaignId, visibility) =>
        set((s) => ({
          campaigns: s.campaigns.map((campaign) =>
            campaign.id === campaignId ? { ...campaign, visibility } : campaign,
          ),
        })),
      setSuccessTargets: (campaignId, successTargets) =>
        set((s) => ({
          campaigns: s.campaigns.map((campaign) =>
            campaign.id === campaignId ? { ...campaign, successTargets } : campaign,
          ),
        })),
      setStatus: (campaignId, status) =>
        set((s) => ({
          campaigns: s.campaigns.map((campaign) =>
            campaign.id === campaignId ? { ...campaign, status } : campaign,
          ),
        })),
      assignTracking: (campaignId, creatorId, offer) =>
        set((s) => ({
          campaigns: s.campaigns.map((campaign) =>
            campaign.id !== campaignId
              ? campaign
              : {
                  ...campaign,
                  participants: campaign.participants.map((participant) =>
                    participant.creatorId !== creatorId
                      ? participant
                      : {
                          ...participant,
                          couponCode: offer.couponCode?.trim() || participant.couponCode,
                          trackingLink: offer.trackingLink?.trim() || participant.trackingLink,
                        }
                  ),
                }
          ),
        })),
    }),
    {
      name: "wesell-campaign-wizard",
      version: 8,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as {
          wizardStep?: number
          wizardDraft?: WizardDraft & { recommended?: string; notRecommended?: string }
        }
        const draft = state.wizardDraft
        if (draft) {
          draft.mandatoryMentions = normalizeMentions(draft.mandatoryMentions)
          if (version < 5) {
            const lines = (value?: string) =>
              (value ?? "")
                .split("\n")
                .map((item) => item.trim())
                .filter(Boolean)
            if (!draft.doList?.length && draft.recommended) draft.doList = lines(draft.recommended)
            if (!draft.dontList?.length && draft.notRecommended) draft.dontList = lines(draft.notRecommended)
            delete draft.recommended
            delete draft.notRecommended
          }
          if (version < 7) delete draft.formId
        }
        if (version < 2 && (state.wizardStep ?? 0) >= 3) state.wizardStep = 5
        if (version < 3 && (state.wizardStep ?? 0) >= 2) state.wizardStep = (state.wizardStep ?? 0) + 1
        if (version < 4 && (state.wizardStep ?? 0) >= 4) state.wizardStep = (state.wizardStep ?? 0) + 1
        if (version < 5 && (state.wizardStep ?? 0) > 6) state.wizardStep = (state.wizardStep ?? 0) - 1
        if (version < 6) state.wizardStep = 0
        if (version < 7) state.wizardStep = stepWithoutForm(state.wizardStep ?? 0)
        if (version < 8) state.wizardStep = stepWithPodium(state.wizardStep ?? 0)
        return {
          wizardStep: state.wizardStep ?? 0,
          wizardDraft: draft ?? {},
        }
      },
      partialize: (state) => ({
        wizardStep: state.wizardStep,
        // A cover waiting for the first save is a blob: URL of this tab only.
        wizardDraft: state.wizardDraft.coverImage?.startsWith("blob:")
          ? { ...state.wizardDraft, coverImage: undefined }
          : state.wizardDraft,
      }),
    }
  )
)
