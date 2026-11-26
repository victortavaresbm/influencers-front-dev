"use client"

import { create } from "zustand"
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware"
import {
  appendWidget,
  applySize,
  buildDefaultLayout,
  removeCard,
  sanitizeCards,
  type CardSize,
  type DashboardCard,
  type WidgetId,
} from "@/lib/dashboard/layout"

const serverStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
}

export type BoardPreset = {
  id: string
  name: string
  cards: DashboardCard[]
}

type DashboardState = {
  cards: DashboardCard[]
  presets: BoardPreset[]
  defaultPresetId: string | null
  activePresetId: string | null
  highlightedId: string | null
  setCards: (cards: DashboardCard[]) => void
  addWidget: (widget: WidgetId) => void
  removeWidget: (id: string) => void
  setCardSize: (id: string, size: CardSize) => void
  reset: () => void
  clearHighlight: () => void
  savePreset: (name: string) => BoardPreset | null
  renamePreset: (id: string, name: string) => boolean
  deletePreset: (id: string) => void
  applyPreset: (id: string) => void
  updatePreset: (id: string) => void
  setDefaultPreset: (id: string) => void
  openDefault: () => void
}

function cloneCards(cards: DashboardCard[]) {
  return cards.map((card) => ({ ...card }))
}

function sanitizePresets(input: unknown): BoardPreset[] {
  if (!Array.isArray(input)) return []
  const presets: BoardPreset[] = []
  const seen = new Set<string>()
  for (const item of input) {
    if (!item || typeof item !== "object") continue
    const preset = item as Partial<BoardPreset>
    if (typeof preset.id !== "string" || typeof preset.name !== "string" || seen.has(preset.id)) continue
    const name = preset.name.trim()
    if (!name) continue
    seen.add(preset.id)
    presets.push({ id: preset.id, name, cards: sanitizeCards(preset.cards) })
  }
  return presets
}

function keptId(value: unknown, presets: BoardPreset[]) {
  return typeof value === "string" && presets.some((preset) => preset.id === value) ? value : null
}

function nameTaken(presets: BoardPreset[], name: string, ignoreId?: string) {
  const key = name.trim().toLowerCase()
  return presets.some((preset) => preset.id !== ignoreId && preset.name.toLowerCase() === key)
}

export const useDashboardStore = create<DashboardState>()(
  persist(
    (set, get) => ({
      cards: buildDefaultLayout(),
      presets: [],
      defaultPresetId: null,
      activePresetId: null,
      highlightedId: null,
      setCards: (cards) => set({ cards }),
      addWidget: (widget) =>
        set((state) => {
          if (state.cards.some((card) => card.widget === widget)) return state
          return { cards: appendWidget(state.cards, widget), highlightedId: widget }
        }),
      removeWidget: (id) =>
        set((state) => ({
          cards: removeCard(state.cards, id),
          highlightedId: state.highlightedId === id ? null : state.highlightedId,
        })),
      setCardSize: (id, size) => set((state) => ({ cards: applySize(state.cards, id, size) })),
      reset: () => set({ cards: buildDefaultLayout(), highlightedId: null, activePresetId: null }),
      clearHighlight: () => set({ highlightedId: null }),
      savePreset: (name) => {
        const trimmed = name.trim()
        if (!trimmed || nameTaken(get().presets, trimmed)) return null
        const preset: BoardPreset = {
          id: crypto.randomUUID(),
          name: trimmed,
          cards: cloneCards(get().cards),
        }
        set((state) => ({ presets: [preset, ...state.presets], activePresetId: preset.id }))
        return preset
      },
      renamePreset: (id, name) => {
        const trimmed = name.trim()
        if (!trimmed || nameTaken(get().presets, trimmed, id)) return false
        if (!get().presets.some((preset) => preset.id === id)) return false
        set((state) => ({
          presets: state.presets.map((preset) => (preset.id === id ? { ...preset, name: trimmed } : preset)),
        }))
        return true
      },
      deletePreset: (id) =>
        set((state) => ({
          presets: state.presets.filter((preset) => preset.id !== id),
          defaultPresetId: state.defaultPresetId === id ? null : state.defaultPresetId,
          activePresetId: state.activePresetId === id ? null : state.activePresetId,
        })),
      applyPreset: (id) => {
        const preset = get().presets.find((item) => item.id === id)
        if (!preset) return
        set({ cards: cloneCards(preset.cards), activePresetId: preset.id, highlightedId: null })
      },
      updatePreset: (id) => {
        if (!get().presets.some((preset) => preset.id === id)) return
        const cards = cloneCards(get().cards)
        set((state) => ({
          presets: state.presets.map((preset) => (preset.id === id ? { ...preset, cards } : preset)),
          activePresetId: id,
        }))
      },
      setDefaultPreset: (id) => {
        if (!get().presets.some((preset) => preset.id === id)) return
        set({ defaultPresetId: id })
      },
      openDefault: () => {
        const preset = get().presets.find((item) => item.id === get().defaultPresetId)
        if (!preset) return
        set({ cards: cloneCards(preset.cards), activePresetId: preset.id, highlightedId: null })
      },
    }),
    {
      name: "wesell-dashboard-layout",
      skipHydration: true,
      storage: createJSONStorage(() => (typeof window === "undefined" ? serverStorage : window.localStorage)),
      partialize: (state) => ({
        cards: state.cards,
        presets: state.presets,
        defaultPresetId: state.defaultPresetId,
        activePresetId: state.activePresetId,
      }),
      merge: (persisted, current) => {
        const stored = persisted as
          | Partial<Pick<DashboardState, "cards" | "presets" | "defaultPresetId" | "activePresetId">>
          | undefined
        const presets = sanitizePresets(stored?.presets)
        return {
          ...current,
          cards: sanitizeCards(stored?.cards),
          presets,
          defaultPresetId: keptId(stored?.defaultPresetId, presets),
          activePresetId: keptId(stored?.activePresetId, presets),
          highlightedId: null,
        }
      },
    },
  ),
)
