"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Check, Coins, FileText, Flag, Mail, Store } from "lucide-react"
import { CampaignPreview } from "@/components/campaigns/wizard/campaign-preview"
import { AiRationalePanel } from "@/components/campaigns/wizard/ai-rationale"
import { MarketplaceCampaignCard } from "@/components/campaigns/wizard/marketplace-campaign-card"
import { CompanyBrief } from "@/components/campaigns/wizard/company-brief"
import { ResearchProgress } from "@/components/campaigns/wizard/research-progress"
import { Insight, MagicCursor } from "@/components/campaigns/wizard/wizard-chrome"
import { stepRationale } from "@/lib/campaigns/ai-rationale"
import { ReuseDialog } from "@/components/campaigns/wizard/reuse-dialog"
import { SaveTemplateDialog } from "@/components/campaigns/wizard/save-template-dialog"
import { WizardQuestion } from "@/components/campaigns/wizard/wizard-question"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Progress } from "@/components/ui/progress"
import { toast } from "@/components/ui/toast"
import { completeCampaignPlan, websiteKey, type CompanyProfile } from "@/lib/campaigns/autofill"
import { researchCompany } from "@/lib/campaigns/research"
import { buildPublishedCampaign, communityPath, snapMinEngagement } from "@/lib/campaigns/shape"
import { stepSummary } from "@/lib/campaigns/step-summary"
import { guidelineById } from "@/lib/campaigns/wizard-guidelines"
import { WIZARD_GROUPS, WIZARD_STEPS, type WizardGroupId } from "@/lib/campaigns/wizard-steps"
import { budgetReady, canOpen, continueHint, groupPercent, isBudgetNotApplicable, nextStepIndex, patchEntries, quantitiesReady, stepByIndex, stepCanContinue, stepDone, stepIndex, stepVisible } from "@/lib/campaigns/wizard-flow"
import { getCampaign } from "@/lib/api/campaigns"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { fromApi, statusFromApi } from "@/lib/campaigns/api-mapping"
import { availableActions, blockedChange, campaignErrorText, canPublish, isReadOnly, lockedFieldText, lockedSteps } from "@/lib/campaigns/edit-rules"
import { changeState, publishDraft } from "@/lib/campaigns/publish"
import { reuseInto } from "@/lib/campaigns/reuse"
import { saveDraft } from "@/lib/campaigns/save-draft"
import { podiumErrorText, podiumSkipBlock } from "@/lib/campaigns/podium-step"
import { scoringErrorText } from "@/lib/campaigns/scoring-step"
import { saveCover } from "@/lib/campaigns/save-cover"
import type { WizardDraft } from "@/lib/stores/campaigns"
import { campaignStatusKey } from "@/lib/i18n"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useI18n } from "@/lib/i18n"
import type { ContentFormat } from "@/lib/mock-data/campaigns"
import { CREATORS } from "@/lib/mock-data/creators"
import { useAuthStore } from "@/lib/stores/auth"
import { useCampaignStore } from "@/lib/stores/campaigns"
import { useSeedingStore } from "@/lib/stores/seeding"
import { cn } from "@/lib/utils"

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function invalidMessage(code: string, field?: string) {
  const scoring = scoringErrorText(code)
  if (scoring) return scoring
  if (code === "campaign_invalid") {
    const podium = podiumErrorText(field)
    if (podium) return podium
  }
  if (code === "campaign_invalid_period") return "Ajuste as datas da campanha: o fim precisa vir depois do início."
  if (code === "campaign_invalid_application_window") return "Ajuste o período de candidatura: ele precisa fechar antes do fim da campanha."
  return field ? `Revise este passo: o servidor recusou o campo ${field}.` : "Revise a Campanha: o servidor recusou o rascunho."
}

export default function CreateCampaignPage() {
  const router = useRouter()
  const user = useAuthStore((state) => state.user)
  const { wizardStep, setWizardStep, wizardDraft, updateWizardDraft, resetWizard, createCampaign, campaigns } = useCampaignStore()
  const draft = wizardDraft
  const step = stepByIndex(wizardStep)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filling, setFilling] = useState(false)
  const [reading, setReading] = useState(false)
  const [company, setCompany] = useState<CompanyProfile | null>(null)
  const [pulse, setPulse] = useState(false)
  const [saving, setSaving] = useState(false)
  const [coverUploading, setCoverUploading] = useState(false)
  // Cover picked before the first save (see sendCover).
  const pendingCover = useRef<Blob | null>(null)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [clicking, setClicking] = useState(false)
  // Files for the AI: read once and never stored, so they live in this tab only.
  const [briefFiles, setBriefFiles] = useState<File[]>([])
  const [researchDone, setResearchDone] = useState(false)
  const organizationId = user?.organizationId ?? "org1"
  const api = useApi()
  const { t } = useI18n()

  useEffect(() => {
    if (!draft.reservedId) updateWizardDraft({ reservedId: `camp_${Date.now()}` })
  }, [draft.reservedId, updateWizardDraft])

  // With a real account the saved Campaign lives in the gamification service:
  // ?id= opens it from there; without ?id= a draft already saved is left
  // behind, so "new Campaign" starts empty. Demo logins keep the local draft.
  useEffect(() => {
    if (!api.signedIn) return
    pendingCover.current = null
    const id = new URLSearchParams(window.location.search).get("id")
    if (!id) {
      if (useCampaignStore.getState().wizardDraft.campaignId) resetWizard()
      return
    }
    let cancelled = false
    getCampaign(api.request, id)
      .then((view) => {
        if (cancelled) return
        const loaded = fromApi(view)
        resetWizard()
        updateWizardDraft({
          ...loaded.draft,
          campaignId: loaded.id,
          version: loaded.version,
          status: statusFromApi(loaded.status),
          reservedId: loaded.id,
          communityLink: communityPath(organizationId, loaded.id),
        })
      })
      .catch((err) => {
        if (cancelled) return
        setError(apiErrorMessage(t, err))
      })
    return () => {
      cancelled = true
    }
    // Runs once per account: reloading the page is how the Member asks for
    // the server's version again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.signedIn])

  useEffect(() => {
    const saved = draft.research
    if (!saved || saved.website !== websiteKey(draft.brandWebsite)) return
    setCompany((current) => current ?? saved.company)
  }, [draft.brandWebsite, draft.research])

  const hint = continueHint(step.id, draft)
  const guide = guidelineById(step.id)
  const summary = step.id === "preview" ? null : stepSummary(step.id, draft)
  const rationale = stepRationale(step.id, draft, draft.research?.suggestion, company ?? draft.research?.company)
  const showRationale = Boolean(draft.aiAccompaniment)

  const ensureBudgetDefault = (targetIndex: number) => {
    const next = stepByIndex(targetIndex)
    if (next.id !== "budget" && next.id !== "terms") return
    const current = useCampaignStore.getState().wizardDraft
    const hasFixo = (current.commercialTerms ?? []).includes("fixo")
    // Sem Fixo, o teto mora em condições comerciais e não se aplica
    if (!hasFixo) {
      if (current.budgetNotApplicable === true && current.budget == null && current.maxInfluencers == null) return
      updateWizardDraft({ budgetNotApplicable: true, budget: undefined, maxInfluencers: undefined })
      return
    }
    if (current.budgetNotApplicable !== undefined) return
    if (isBudgetNotApplicable(current)) {
      updateWizardDraft({ budgetNotApplicable: true, budget: undefined, maxInfluencers: undefined })
    }
  }

  const goTo = (index: number) => {
    if (filling) return
    if (!canOpen(index, wizardStep, draft)) return
    ensureBudgetDefault(index)
    setWizardStep(index)
  }

  const skip = () => {
    const blocked = step.id === "podium" ? podiumSkipBlock(draft.podium) : null
    if (blocked) {
      setError(blocked)
      return
    }
    updateWizardDraft({ skippedSteps: [...new Set([...(draft.skippedSteps ?? []), step.id])] })
    const latest = useCampaignStore.getState().wizardDraft
    goTo(nextStepIndex(wizardStep, latest, 1))
  }

  const ensureResearch = async () => {
    const current = useCampaignStore.getState().wizardDraft
    setError(null)
    const key = websiteKey(current.brandWebsite)
    const saved = current.research?.website === key ? current.research : null
    if (saved) {
      setCompany(saved.company)
      setNote(saved.company.summary)
      return true
    }
    if (!current.brandWebsite?.trim() && briefFiles.length === 0) {
      setError("Informe o site da marca ou envie um arquivo para a IA ler.")
      return false
    }
    setReading(true)
    setResearchDone(false)
    setNote(briefFiles.length > 0 ? "Lendo os arquivos e a empresa…" : "Abrindo o site e lendo a empresa…")
    const started = Date.now()
    try {
      const result = await researchCompany(fetch, {
        website: current.brandWebsite ?? "",
        organizationName: user?.organizationName ?? "",
        files: briefFiles,
      })
      if (result.status === "error") {
        setError(result.message)
        return false
      }
      if (result.unread.length > 0) {
        toast.add({ title: "Parte do material não foi lida", description: `${result.unread.join(", ")}. A IA usou o restante.` })
      }
      const profile = result.company
      const suggestion = completeCampaignPlan(result.suggestion, profile, current.brandWebsite ?? "")
      updateWizardDraft({ research: { website: key, company: profile, suggestion } })
      setCompany(profile)
      setNote(profile.summary)
      const elapsed = Date.now() - started
      if (elapsed < 7200) await wait(7200 - elapsed)
      setResearchDone(true)
      await wait(700)
      return true
    } catch {
      setError("Não foi possível ler a empresa.")
      return false
    } finally {
      setReading(false)
      setResearchDone(false)
    }
  }

  const fieldElement = (field: string) => {
    const found = document.querySelector(`[data-ai-field="${field}"]`)
    if (found && found.getBoundingClientRect().width > 8) return found
    if (field === "mandatoryMentions") return document.querySelector(`[data-ai-field="mandatoryHashtags"]`)
    if (field === "minFollowers" || field === "maxFollowers") return document.querySelector(`[data-ai-field="audienceTiers"]`)
    if (field === "objective") return document.querySelector(`[data-ai-field="strategy"]`)
    if (field === "contentFormats") return document.querySelector(`[data-ai-field="formatQuantities"]`)
    return found
  }

  const optionElement = async (id: string) => {
    const selector = `[data-ai-option="${CSS.escape(String(id))}"]`
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const found = document.querySelector(selector)
      if (found && found.getBoundingClientRect().height > 4) return found
      await wait(40)
    }
    return null
  }

  const pointAtElement = async (element: Element) => {
    element.scrollIntoView({ block: "center", behavior: "smooth" })
    await wait(180)
    const rect = element.getBoundingClientRect()
    const next = { x: rect.left + rect.width / 2, y: rect.top + Math.min(rect.height / 2, 28) }
    setCursor((current) => current ?? { x: window.innerWidth - 72, y: 96 })
    await wait(30)
    setCursor(next)
    await wait(480)
    return next
  }

  const wandClick = async (element: Element) => {
    await pointAtElement(element)
    setClicking(true)
    await wait(90)
    if (element instanceof HTMLElement) element.click()
    await wait(160)
    setClicking(false)
    await wait(180)
  }

  const openMenu = async (field: string) => {
    const trigger = fieldElement(field)
    if (!trigger) return false
    window.dispatchEvent(new CustomEvent("ai-close-menu", { detail: {} }))
    await wait(120)
    await pointAtElement(trigger)
    setClicking(true)
    await wait(90)
    window.dispatchEvent(new CustomEvent("ai-open-menu", { detail: { field } }))
    await wait(160)
    setClicking(false)
    await wait(320)
    return true
  }

  const closeMenu = async (field?: string) => {
    window.dispatchEvent(new CustomEvent("ai-close-menu", { detail: field ? { field } : {} }))
    await wait(220)
  }

  const pickOptions = async (field: string, ids: string[], multi = false) => {
    const opened = await openMenu(field)
    if (!opened) return false
    // Portal do dropdown precisa montar os data-ai-option antes do clique
    await wait(280)
    let picked = 0
    for (const id of ids) {
      const option = await optionElement(id)
      if (!option) continue
      const alreadyChecked =
        option.getAttribute("data-state") === "checked" ||
        option.getAttribute("aria-checked") === "true" ||
        option.querySelector('[data-state="checked"], [aria-checked="true"]') != null
      if (alreadyChecked) {
        await pointAtElement(option)
        picked += 1
        await wait(160)
        continue
      }
      await wandClick(option)
      picked += 1
      await wait(260)
    }
    await closeMenu(field)
    if (!multi) await wait(80)
    return picked > 0
  }

  const DROPDOWN_FIELDS = new Set([
    "creatorLanguage",
    "targetNetworks",
    "audienceTiers",
    "targetNiches",
    "minEngagement",
    "niche",
    "niches",
  ])

  const INLINE_SINGLE = new Set(["strategy", "visibility"])
  const INLINE_MULTI = new Set(["audienceAges", "tactics", "commercialTerms", "formatQuantities"])
  const YES_NO = new Set(["recommendToMatching", "applicationCap"])
  const LIST_FIELDS = new Set(["doList", "dontList", "productCategories", "mandatoryHashtags"])

  const playField = async (key: string, value: unknown) => {
    setPulse(true)
    if (key === "contentFormats" || key === "objective" || key === "minFollowers" || key === "maxFollowers") {
      updateWizardDraft({ [key]: value })
      return
    }

    if (LIST_FIELDS.has(key) && Array.isArray(value)) {
      const host = fieldElement(key) || (key === "productCategories" ? fieldElement("productCategoriesInput") : null)
      if (host) await pointAtElement(host)
      const built: unknown[] = []
      for (const item of value) {
        built.push(item)
        setClicking(true)
        await wait(90)
        updateWizardDraft({ [key]: [...built] })
        await wait(140)
        setClicking(false)
        const latest = fieldElement(key)
        if (latest) {
          const rect = latest.getBoundingClientRect()
          setCursor({ x: rect.left + Math.min(48, rect.width / 2), y: rect.bottom - 18 })
        }
        await wait(480)
      }
      return
    }

    if (key === "applicationCap" && typeof value === "number") {
      const limited = value >= 1
      const host = fieldElement(key)
      if (host) await pointAtElement(host)
      const option = await optionElement(String(limited))
      if (option) await wandClick(option)
      else updateWizardDraft({ applicationCap: limited ? Math.max(1, value) : 0 })
      return
    }

    if (YES_NO.has(key) && typeof value === "boolean") {
      const host = fieldElement(key)
      if (host) await pointAtElement(host)
      const option = await optionElement(String(value))
      if (option) await wandClick(option)
      else updateWizardDraft({ [key]: value })
      return
    }

    if (INLINE_SINGLE.has(key) && (typeof value === "string" || typeof value === "number")) {
      const host = fieldElement(key)
      if (host) await pointAtElement(host)
      const option = await optionElement(String(value))
      if (option) await wandClick(option)
      else updateWizardDraft({ [key]: value })
      return
    }

    if (INLINE_MULTI.has(key) && Array.isArray(value)) {
      const host = fieldElement(key)
      if (host) await pointAtElement(host)
      const ids = value.map((item) => (item && typeof item === "object" && "format" in item ? String((item as { format: string }).format) : String(item)))
      for (const id of ids) {
        const option = await optionElement(id)
        if (option) await wandClick(option)
        await wait(180)
      }
      if (key === "formatQuantities") {
        updateWizardDraft({ formatQuantities: value as never, contentFormats: ids as ContentFormat[] })
      }
      return
    }

    if (key === "commission" && value && typeof value === "object") {
      const mode = (value as { mode?: string }).mode
      const amount = (value as { value?: number }).value
      if (mode) {
        const host = fieldElement(key)
        if (host) await pointAtElement(host)
        const option = await optionElement(mode)
        if (option) await wandClick(option)
        updateWizardDraft({
          commission: value as never,
          commissionModes: [mode as "percent" | "fixed" | "contract"],
          ...(mode === "percent" ? { commissionPercent: amount } : {}),
          ...(mode === "fixed" ? { commissionFixed: amount } : {}),
          ...(mode === "contract" ? { bannerOffer: "contact" as const, perInfluencerFee: "contact" as const } : {}),
        })
        return
      }
    }

    if (key === "minEngagement" && typeof value === "number") {
      const snapped = snapMinEngagement(value) ?? 2
      const optionId = String(snapped)
      const ok = await pickOptions(key, [optionId], false)
      // Radix radio às vezes não aplica só com click programático — garante o valor no draft
      updateWizardDraft({ minEngagement: snapped })
      if (!ok) {
        const host = fieldElement(key)
        if (host) await pointAtElement(host)
      }
      return
    }

    if (DROPDOWN_FIELDS.has(key)) {
      // UI de nichos na identificação usa data-ai-field="niche"
      const uiField = key === "niches" ? "niche" : key
      if (Array.isArray(value)) {
        const ids = value.map((item) => (item && typeof item === "object" && "format" in item ? String((item as { format: string }).format) : String(item)))
        const ok = await pickOptions(uiField, ids, true)
        if (key === "niches" || key === "niche") {
          // Garante o estado final mesmo se algum click do menu falhar
          updateWizardDraft({ niches: ids, niche: ids.join(" · ") || undefined })
        } else if (!ok) {
          const patch: Record<string, unknown> = { [key]: value }
          if (key === "formatQuantities") patch.contentFormats = ids
          updateWizardDraft(patch)
        }
        return
      }
      if (typeof value === "string" || typeof value === "number") {
        const ids = key === "niche" || key === "niches"
          ? String(value)
              .split(/[·,|/]/)
              .map((item) => item.trim())
              .filter(Boolean)
          : [String(value)]
        const ok = await pickOptions(uiField, ids, ids.length > 1)
        if (key === "niche" || key === "niches") {
          updateWizardDraft({ niches: ids, niche: ids.join(" · ") || undefined })
        } else if (!ok) {
          updateWizardDraft({ [key]: value })
        }
        return
      }
    }

    const target = fieldElement(key)
    if (target) await pointAtElement(target)

    if (typeof value === "string" && ["name", "description", "audienceNotes", "audienceCountry", "creatorLocation"].includes(key)) {
      const point = target ? target.getBoundingClientRect() : null
      const size = value.length > 90 ? 4 : 1
      const delay = value.length > 90 ? 14 : 26
      for (let index = size; index <= value.length; index += size) {
        const built = value.slice(0, index)
        updateWizardDraft({ [key]: built })
        if (point) setCursor({ x: point.left + Math.min(24 + built.length * 1.1, Math.max(point.width - 16, 24)), y: point.top + point.height / 2 })
        await wait(delay)
      }
      if (value.length % size) updateWizardDraft({ [key]: value })
      return
    }

    if (typeof value === "number" && value >= 20 && ["budget", "fixedFeePerPost", "perInfluencerFee", "maxInfluencers"].includes(key)) {
      if (target) await wandClick(target)
      const steps = 6
      for (let step = 1; step <= steps; step += 1) {
        updateWizardDraft({ [key]: Math.round((value * step) / steps) })
        await wait(45)
      }
      return
    }

    if (key === "successTargets" && Array.isArray(value)) {
      const host = fieldElement(key)
      if (host) await pointAtElement(host)
      const built: { metric: string; target: number }[] = []
      for (const item of value) {
        if (!item || typeof item !== "object" || !("metric" in item)) continue
        const row = item as { metric: string; target?: number }
        const metric = String(row.metric)
        const target = Number.isFinite(Number(row.target)) ? Math.max(0, Number(row.target)) : 0
        if (!metric) continue
        const option = await optionElement(metric)
        if (option) {
          await pointAtElement(option)
          setClicking(true)
          await wait(90)
          setClicking(false)
          await wait(160)
        } else if (host) {
          await pointAtElement(host)
        }
        built.push({ metric, target })
        updateWizardDraft({ successTargets: [...built] })
        await wait(480)
      }
      return
    }

    if (Array.isArray(value)) {
      const host = fieldElement(key)
      if (host) await pointAtElement(host)
      const built: unknown[] = []
      for (const item of value) {
        built.push(item)
        updateWizardDraft({ [key]: [...built] })
        await wait(420)
      }
      return
    }

    updateWizardDraft({ [key]: value })
    await wait(320)
  }

  const saveToApi = async (): Promise<string | null> => {
    setSaving(true)
    setError(null)
    try {
      const result = await saveDraft(api.request, useCampaignStore.getState().wizardDraft)
      if (result.status === "saved") {
        updateWizardDraft({
          campaignId: result.id,
          version: result.version,
          reservedId: result.id,
          communityLink: communityPath(organizationId, result.id),
        })
        window.history.replaceState(null, "", `/campaigns/create?id=${encodeURIComponent(result.id)}`)
        toast.add({ title: "Rascunho salvo", description: "Qualquer Membro da Marca pode abrir em Campanhas e continuar." })
        await sendPendingCover()
        return result.id
      } else if (result.status === "conflict") {
        setError("Esta Campanha foi alterada por outro Membro. Recarregue a página para ver a versão atual; o que está na tela não foi salvo.")
      } else {
        setError(invalidMessage(result.code, result.field))
        setWizardStep(stepIndex(result.stepId))
      }
    } catch (err) {
      setError(campaignErrorText(err) ?? apiErrorMessage(t, err))
    } finally {
      setSaving(false)
    }
    return null
  }

  // The cover needs a saved Campaign, and the wizard asks for it before the
  // fields a save requires. Without an id the image waits here, in this tab,
  // and goes right after the first save. A failed upload keeps it waiting.
  const sendCover = async (image: Blob) => {
    const result = await saveCover(api.request, useCampaignStore.getState().wizardDraft, image)
    if (result.status === "saved") {
      pendingCover.current = null
      updateWizardDraft({ version: result.version, coverImage: result.coverUrl })
    } else if (result.status === "pending") {
      pendingCover.current = image
      updateWizardDraft({ coverImage: URL.createObjectURL(image) })
    } else if (result.status === "cover_failed") {
      pendingCover.current = image
      setError(result.message)
    } else {
      setError("Esta Campanha foi alterada por outro Membro. Recarregue a página para ver a versão atual; o que está na tela não foi salvo.")
    }
  }

  const uploadCoverToApi = async (image: Blob) => {
    setCoverUploading(true)
    setError(null)
    try {
      await sendCover(image)
    } catch (err) {
      setError(campaignErrorText(err) ?? apiErrorMessage(t, err))
    } finally {
      setCoverUploading(false)
    }
  }

  const sendPendingCover = async () => {
    if (pendingCover.current) await sendCover(pendingCover.current)
  }

  const keepSaved = (id: string, version: number) => {
    updateWizardDraft({ campaignId: id, version, reservedId: id, communityLink: communityPath(organizationId, id) })
    window.history.replaceState(null, "", `/campaigns/create?id=${encodeURIComponent(id)}`)
  }

  const publishToApi = async () => {
    setSaving(true)
    setError(null)
    try {
      const result = await publishDraft(api.request, useCampaignStore.getState().wizardDraft)
      if (result.status === "published") {
        keepSaved(result.id, result.version)
        updateWizardDraft({ status: result.campaignStatus })
        await sendPendingCover()
        toast.add({ title: "Campanha publicada", description: t(campaignStatusKey(result.campaignStatus)) })
      } else if (result.status === "publish_failed") {
        keepSaved(result.id, result.version)
        setError(campaignErrorText(result.error) ?? apiErrorMessage(t, result.error))
        await sendPendingCover()
      } else if (result.status === "conflict") {
        setError("Esta Campanha foi alterada por outro Membro. Recarregue a página para ver a versão atual; o que está na tela não foi salvo.")
      } else {
        setError(invalidMessage(result.code, result.field))
        setWizardStep(stepIndex(result.stepId))
      }
    } catch (err) {
      setError(campaignErrorText(err) ?? apiErrorMessage(t, err))
    } finally {
      setSaving(false)
    }
  }

  const [pendingAction, setPendingAction] = useState<"cancel" | "archive" | null>(null)
  const runAction = async (action: "cancel" | "archive") => {
    const current = useCampaignStore.getState().wizardDraft
    if (!current.campaignId || current.version === undefined) return
    setSaving(true)
    setError(null)
    try {
      const result = await changeState(api.request, current.campaignId, current.version, action)
      updateWizardDraft({ version: result.version, status: result.campaignStatus })
      toast.add({ title: action === "cancel" ? "Campanha cancelada" : "Campanha arquivada" })
    } catch (err) {
      setError(campaignErrorText(err) ?? apiErrorMessage(t, err))
    } finally {
      setSaving(false)
      setPendingAction(null)
    }
  }

  // The status decides what may change; the server has the last word.
  const today = new Date().toLocaleDateString("sv-SE")
  const readOnly = isReadOnly(draft.status)
  const stepLocked = readOnly || lockedSteps(draft.status).includes(step.id)
  const actions = availableActions(draft.campaignId ? draft.status : undefined)
  const changeDraft = (patch: WizardDraft) => {
    // Steps send their fields together: only the ones that change count.
    const changed = Object.fromEntries(
      Object.entries(patch).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(draft[key as keyof WizardDraft]))
    ) as WizardDraft
    const blocked = blockedChange(draft.status, changed, today, draft)
    if (blocked) {
      setError(lockedFieldText(blocked))
      return
    }
    updateWizardDraft(patch)
  }

  const isDraft = !draft.campaignId || !draft.status || draft.status === "rascunho"
  // What a published Campaign may never lose; a draft saves with whatever it has.
  const complete = Boolean(draft.name?.trim()) && Boolean(draft.strategy) && Boolean(draft.visibility) && budgetReady(draft) && quantitiesReady(draft)

  const reuse = (source: WizardDraft, from: string) => {
    const next = reuseInto(useCampaignStore.getState().wizardDraft, source)
    pendingCover.current = null
    setBriefFiles([])
    setCompany(null)
    setError(null)
    resetWizard()
    updateWizardDraft(next)
    setNote(`Preenchido com ${from}. Revise os passos e defina as datas.`)
  }

  const save = (status: "rascunho" | "aberta") => {
    if (saving || (!complete && !(api.signedIn && status === "rascunho" && isDraft))) return
    if (status === "aberta" && !draft.termsAccepted) return
    if (api.signedIn) {
      if (readOnly) return
      if (status === "aberta") {
        if (canPublish(draft)) void publishToApi()
      } else {
        void saveToApi()
      }
      return
    }
    setSaving(true)
    const { campaign, seeding } = buildPublishedCampaign(draft, user ?? {}, CREATORS, status)
    createCampaign(campaign)
    if (seeding) useSeedingStore.getState().createCampaign(seeding)
    resetWizard()
    router.push(`/campaigns/${campaign.id}`)
  }

  const advance = async () => {
    if (filling || reading) return
    const current = useCampaignStore.getState().wizardDraft
    if (step.id === "community" && current.reservedId) {
      updateWizardDraft({ communityLink: communityPath(organizationId, current.reservedId) })
    }
    let latest = useCampaignStore.getState().wizardDraft
    const tentativeNext = nextStepIndex(wizardStep, latest, 1)
    if (!canOpen(tentativeNext, wizardStep, latest)) return
    if (step.id === "website" && latest.aiAccompaniment) {
      const ready = await ensureResearch()
      if (!ready) return
      latest = useCampaignStore.getState().wizardDraft
    }
    // Visibilidade secreta: realinha sugestão e pula recomendação/teto
    if (step.id === "privacy" && latest.research?.suggestion && latest.research.company) {
      const suggestion = completeCampaignPlan(
        {
          ...latest.research.suggestion,
          visibility: latest.visibility,
        },
        latest.research.company,
        latest.brandWebsite ?? "",
      )
      updateWizardDraft({
        research: {
          website: latest.research.website,
          company: latest.research.company,
          suggestion,
        },
        ...(latest.visibility === "secreta"
          ? { recommendToMatching: undefined, applicationCap: undefined }
          : {}),
      })
      latest = useCampaignStore.getState().wizardDraft
    }
    const nextIndex = nextStepIndex(wizardStep, latest, 1)
    const nextStep = stepByIndex(nextIndex)
    ensureBudgetDefault(nextIndex)
    latest = useCampaignStore.getState().wizardDraft
    let suggestion = latest.aiAccompaniment ? latest.research?.suggestion : undefined
    // Ao sair da Estratégia, realinha o plano às decisões confirmadas (grafo reativo)
    if (
      suggestion &&
      latest.research?.company &&
      latest.strategy &&
      step.id === "strategy" &&
      nextStep.id === "tactics"
    ) {
      suggestion = completeCampaignPlan(
        suggestion,
        latest.research.company,
        latest.brandWebsite ?? "",
        "",
        latest.strategy,
      )
      updateWizardDraft({
        research: {
          website: latest.research.website,
          company: latest.research.company,
          suggestion,
        },
      })
      latest = useCampaignStore.getState().wizardDraft
    }
    const entries = suggestion ? patchEntries(nextStep.id, suggestion, latest) : []
    if (entries.length) setFilling(true)
    setWizardStep(nextIndex)
    if (!entries.length) return
    try {
      await wait(360)
      for (const [key, value] of entries) {
        await playField(String(key), value)
      }
    } finally {
      setCursor(null)
      setClicking(false)
      setFilling(false)
      setPulse(false)
      window.dispatchEvent(new CustomEvent("ai-close-menu", { detail: {} }))
    }
  }

  const changeBriefFiles = (files: File[]) => {
    setBriefFiles(files)
    setCompany(null)
    setNote(null)
    setError(null)
    // The plan came from the previous files.
    updateWizardDraft({ research: undefined, ...(files.length > 0 ? { aiAccompaniment: true } : {}) })
  }

  const resetForm = () => {
    if (filling || reading) return
    setBriefFiles([])
    setCompany(null)
    setNote(null)
    setError(null)
    setCursor(null)
    setClicking(false)
    setPulse(false)
    setResearchDone(false)
    setSaving(false)
    window.dispatchEvent(new CustomEvent("ai-close-menu", { detail: {} }))
    resetWizard()
  }

  const hasDraft =
    wizardStep > 0 ||
    Boolean(
      draft.brandWebsite ||
        draft.name ||
        draft.strategy ||
        draft.aiAccompaniment ||
        draft.research ||
        draft.tactics?.length ||
        draft.visibility,
    )

  const icons: Record<WizardGroupId, typeof Flag> = {
    campanha: Flag,
    marketplace: Store,
    condicoes: Coins,
    briefing: FileText,
    convites: Mail,
  }

  return (
    <div className="relative min-h-full flex-1 bg-zinc-50">
      {cursor ? <MagicCursor x={cursor.x} y={cursor.y} clicking={clicking} /> : null}
      <div className={cn("mx-auto grid min-h-full content-center gap-8 px-4 py-8 lg:px-8", showRationale ? "max-w-7xl lg:grid-cols-[200px_minmax(0,1fr)_300px]" : "max-w-6xl lg:grid-cols-[240px_minmax(0,1fr)]")}>
        <aside className="space-y-3">
          {WIZARD_GROUPS.map((group) => {
            const percent = groupPercent(group.id, draft)
            const complete = percent >= 100
            const open = step.group === group.id
            const Icon = icons[group.id]
            return (
              <div key={group.id} className={cn("rounded-[22px] border bg-white p-3 shadow-sm", open ? "border-zinc-900" : "border-zinc-200")}>
                <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => goTo(stepIndex(WIZARD_STEPS.find((item) => item.group === group.id)?.id ?? "website"))}>
                  <span
                    key={complete ? "done" : "todo"}
                    className={cn(
                      "flex size-8 items-center justify-center rounded-full transition-colors",
                      complete ? "animate-in zoom-in-95 bg-emerald-500 text-white duration-300" : open ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-500",
                    )}
                  >
                    {complete ? <Check className="size-4" /> : <Icon className="size-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-zinc-900">{group.label}</span>
                    <span className={cn("block text-xs", complete ? "font-medium text-emerald-600" : "text-zinc-400")}>
                      {complete ? "Completo" : `${percent}% completo`}
                    </span>
                  </span>
                </button>
                <Progress
                  key={complete ? `${group.id}-done` : group.id}
                  value={percent}
                  aria-label={`${group.label}: ${percent}% completo`}
                  className={cn(
                    "mt-2.5 gap-0",
                    complete &&
                      "animate-in zoom-in-95 duration-500 [&_[data-slot=progress-indicator]]:bg-emerald-500 [&_[data-slot=progress-track]]:bg-emerald-100",
                  )}
                />
                {open ? (
                  <div className="mt-3 space-y-1 border-t border-zinc-100 pt-2">
                    {WIZARD_STEPS.filter((item) => item.group === group.id && stepVisible(item.id, draft)).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={cn("flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs", item.id === step.id ? "font-medium text-zinc-900" : "text-zinc-500")}
                        onClick={() => goTo(stepIndex(item.id))}
                      >
                        {item.title}
                        {stepDone(item.id, draft) ? <Check className="size-3.5 text-zinc-900" /> : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            )
          })}
        </aside>

        <div className="relative mx-auto w-full max-w-2xl">
          {api.signedIn && draft.campaignId && draft.status ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Status</span>
                <Badge variant={readOnly ? "secondary" : "default"}>{t(campaignStatusKey(draft.status))}</Badge>
              </div>
              <div className="flex gap-2">
                {actions.cancel ? (
                  <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => setPendingAction("cancel")}>
                    Cancelar campanha
                  </Button>
                ) : null}
                {actions.archive ? (
                  <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => setPendingAction("archive")}>
                    Arquivar
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
          {stepLocked && step.id !== "preview" ? (
            <p className="mb-3 text-sm text-muted-foreground">
              {readOnly ? lockedFieldText("readOnly") : "Com a Campanha em execução, este passo fica só para leitura."}
            </p>
          ) : null}
          {step.id === "website" && api.signedIn && isDraft && !filling && !reading ? (
            <div className="mb-5">
              <ReuseDialog replaces={hasDraft} onUse={reuse} />
            </div>
          ) : null}
          <fieldset disabled={stepLocked} className="contents">
          <div key={step.id} className="animate-in fade-in duration-300">
            {step.id === "preview" ? (
              <CampaignPreview draft={draft} />
            ) : (
              <WizardQuestion
                step={step.id}
                draft={draft}
                organizationId={organizationId}
                organizationName={user?.organizationName ?? ""}
                campaigns={campaigns}
                pulse={pulse}
                onChange={changeDraft}
                onCoverImage={api.signedIn && !readOnly ? (image) => void uploadCoverToApi(image) : undefined}
                coverUploading={coverUploading}
                onNeedCampaign={api.signedIn ? saveToApi : undefined}
                briefFiles={briefFiles}
                onBriefFiles={changeBriefFiles}
                onNext={advance}
                onClear={resetForm}
                canClear={hasDraft && !filling && !reading}
                filling={reading || filling}
              />
            )}
          </div>
          </fieldset>

          <div className="mt-6">
            {reading ? (
              <ResearchProgress active={reading} done={researchDone} website={draft.brandWebsite} />
            ) : step.id === "website" && (company || draft.research?.company) ? (
              <CompanyBrief
                company={company ?? draft.research!.company}
                suggestion={draft.research?.suggestion}
              />
            ) : (
              <Insight>
                {summary ? (
                  <>
                    <span className="font-semibold">Resumo. </span>
                    {summary}
                  </>
                ) : (
                  note ?? guide.card
                )}
              </Insight>
            )}
          </div>
          {step.id === "preview" ? (
            <div className="mt-6">
              <MarketplaceCampaignCard
                draft={draft}
                organizationName={user?.organizationName ?? company?.name ?? draft.research?.company?.name ?? ""}
                organizationPhoto={user?.photo}
              />
            </div>
          ) : null}
          {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
          {hint ? <p className="mt-2 text-sm text-zinc-500">{hint}</p> : null}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <Button type="button" variant="outline" size="lg" onClick={() => goTo(nextStepIndex(wizardStep, draft, -1))} disabled={wizardStep === 0 || filling || reading}>
              Anterior
            </Button>
            <div className="flex flex-wrap items-center justify-end gap-3">
              {step.optional && step.id !== "website" ? (
                <Button type="button" variant="link" className="h-auto px-0" onClick={skip} disabled={filling}>Pular por agora</Button>
              ) : null}
              {step.id === "preview" && readOnly ? null : step.id === "preview" && draft.campaignId && draft.status && draft.status !== "rascunho" ? (
                <Button type="button" size="lg" onClick={() => save("rascunho")} disabled={saving || !complete}>
                  Salvar alterações
                </Button>
              ) : step.id === "preview" ? (
                <>
                  <label className="flex items-center gap-2 text-sm text-zinc-700">
                    <Checkbox checked={Boolean(draft.termsAccepted)} onCheckedChange={(checked) => updateWizardDraft({ termsAccepted: checked === true })} />
                    Aceito os termos da campanha
                  </label>
                  {api.signedIn ? <SaveTemplateDialog draft={draft} /> : null}
                  <Button type="button" variant="outline" size="lg" onClick={() => save("rascunho")} disabled={saving || (!api.signedIn && !complete)}>
                    Salvar rascunho
                  </Button>
                  <Button type="button" size="lg" onClick={() => save("aberta")} disabled={saving || !complete || !draft.termsAccepted}>
                    Publicar
                  </Button>
                </>
              ) : (
                <>
                  {api.signedIn && !readOnly ? (
                    <Button type="button" variant="outline" size="lg" onClick={() => save("rascunho")} disabled={saving || filling || reading || (!isDraft && !complete)}>
                      {saving ? "Salvando…" : isDraft ? "Salvar rascunho" : "Salvar alterações"}
                    </Button>
                  ) : null}
                  <Button type="button" size="lg" onClick={advance} disabled={!stepCanContinue(step.id, draft) || filling || reading}>
                  Próximo
                </Button>
                </>
              )}
            </div>
          </div>
        </div>

        <Dialog open={pendingAction !== null} onOpenChange={(open) => (open ? null : setPendingAction(null))}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{pendingAction === "cancel" ? "Cancelar esta campanha?" : "Arquivar esta campanha?"}</DialogTitle>
              <DialogDescription>
                {pendingAction === "cancel"
                  ? "A campanha sai do ar e não volta: depois de cancelada, só pode ser arquivada."
                  : "A campanha fica só para consulta e não aceita mais mudanças."}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPendingAction(null)} disabled={saving}>
                Voltar
              </Button>
              <Button
                type="button"
                variant={pendingAction === "cancel" ? "destructive" : "default"}
                onClick={() => pendingAction && void runAction(pendingAction)}
                disabled={saving}
              >
                {pendingAction === "cancel" ? "Cancelar campanha" : "Arquivar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {showRationale ? (
          <AiRationalePanel
            rationale={rationale}
            stepId={step.id}
            draft={draft}
            suggestion={draft.research?.suggestion}
            company={company ?? draft.research?.company}
          />
        ) : null}
      </div>
    </div>
  )
}
