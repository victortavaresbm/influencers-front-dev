"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Paperclip } from "lucide-react"
import { TopBar } from "@/components/layout/top-bar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Markdown } from "@/components/ui/markdown"
import { OwnCampaignRanking } from "@/components/creator/own-ranking"
import {
  briefingDeliverables,
  campaignBriefing,
  campaignLoadIssue,
  loadCreatorCampaign,
  participate,
  participationStatusKey,
  type CampaignBriefing,
  type CampaignDetail,
} from "@/lib/api/creator-campaigns"
import type { CampaignMaterial } from "@/lib/api/campaign-materials"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { closingDeadline } from "@/lib/campaigns/creator-ranking"
import { formatDateRangeBR } from "@/lib/dates"
import { fileSize } from "@/lib/file-size"
import { useI18n } from "@/lib/i18n"
import { formatCents } from "@/lib/sales/sales"

type Load = { status: "loading" } | { status: "ready"; campaign: CampaignDetail } | { status: "failed"; error: unknown }

// A Campaign from the services, opened inside its Marca when the Creator is
// linked (?marca=), else from the showcase. The button follows nextStep:
// the Marca's form, a direct entry or a request (architecture#65).
export function RealCampaign({ id, marcaId }: { id: string; marcaId: string | null }) {
  const { t } = useI18n()
  const router = useRouter()
  const { requestIn } = useApi()
  const [load, setLoad] = useState<Load>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadCreatorCampaign(requestIn, id, marcaId).then(
      (campaign) => !cancelled && setLoad({ status: "ready", campaign }),
      (error: unknown) => !cancelled && setLoad({ status: "failed", error }),
    )
    return () => {
      cancelled = true
    }
  }, [requestIn, id, marcaId, attempt])

  const back = (
    <Link href="/creator/opportunities">
      <Button variant="outline" size="sm" className="gap-1.5">
        <ArrowLeft size={14} /> {t("pages.back")}
      </Button>
    </Link>
  )

  if (load.status === "loading") return <TopBar title="…" leading={back} />
  if (load.status === "failed") {
    // A suspended Marca denies the Campaign: say so; the row stays in the list.
    const issue = campaignLoadIssue(load.error)
    return (
      <div className="flex flex-1 flex-col">
        <TopBar title="" leading={back} />
        <div className="flex flex-col items-center gap-3 p-16 text-center text-sm text-zinc-500">
          {issue === "suspended"
            ? t("creatorCampaigns.suspended")
            : issue === "gone"
              ? t("creatorCampaigns.unavailable")
              : apiErrorMessage(t, load.error)}
          {issue !== "retry" ? null : (
            <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              {t("marca.retry")}
            </Button>
          )}
        </div>
      </div>
    )
  }

  const { campaign } = load
  const status = campaign.participationStatus
  const briefing = campaignBriefing(campaign)
  // For everyone, before joining; null without an end date or once it closed.
  const rankingCloses = closingDeadline(campaign.endDate)

  const join = async () => {
    setBusy(true)
    setMessage(null)
    const result = await participate(requestIn, campaign)
    setBusy(false)
    if (result.kind === "apply") return router.push(result.href)
    if (result.kind === "refused") return setMessage(t(result.message))
    if (result.kind === "failed") return setMessage(apiErrorMessage(t, result.error))
    setAttempt((n) => n + 1)
  }

  const offer = campaign.offer
  const req = campaign.requirements
  return (
    <div className="flex flex-1 flex-col">
      <TopBar title={campaign.name} subtitle={campaign.brand.name} leading={back} />
      <div className="mx-auto w-full max-w-3xl space-y-4 p-6">
        <Card className="space-y-3 p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2">
              <p className="text-sm text-zinc-500">{campaign.brand.name}</p>
              {campaign.visibility === "PRIVATE" ? <Badge variant="secondary">Comunidade</Badge> : null}
            </div>
            <div className="text-right">
              <p className="text-xs text-zinc-400">Período</p>
              <p className="text-sm font-medium text-zinc-800">{formatDateRangeBR(campaign.startDate, campaign.endDate)}</p>
            </div>
          </div>
          {offer?.type === "SHOW" ? (
            <p className="text-sm text-zinc-700">
              {[
                offer.fixedFeePerPostCents != null ? `${formatCents(offer.fixedFeePerPostCents)} por post` : null,
                offer.commissionPercent != null ? `${offer.commissionPercent}% de comissão` : null,
                offer.commissionFixedCents != null ? `${formatCents(offer.commissionFixedCents)} por venda` : null,
              ].filter(Boolean).join(" · ")}
            </p>
          ) : null}
          {req && (req.minFollowers || req.minEngagement || req.niches?.length) ? (
            <div>
              <p className="text-xs text-zinc-500">
                {[
                  req.minFollowers ? `${req.minFollowers.toLocaleString("pt-BR")}+ seguidores` : null,
                  req.minEngagement ? `${req.minEngagement}%+ engajamento` : null,
                  req.niches?.length ? req.niches.join(", ") : null,
                ].filter(Boolean).join(" · ")}
              </p>
              <p className="text-[11px] text-zinc-400">{t("creatorCampaigns.requirementsNote")}</p>
            </div>
          ) : null}
        </Card>

        <Card className="flex items-center justify-between gap-4 border-zinc-900 p-4">
          <p className="text-sm text-zinc-700">
            {message ??
              (status
                ? t("creatorCampaigns.status", { status: t(participationStatusKey(status)) })
                : campaign.nextStep
                  ? null
                  : t("creatorCampaigns.error.closed"))}
          </p>
          {campaign.nextStep ? (
            <Button disabled={busy} onClick={join}>
              {campaign.nextStep === "APPLY" ? t("forms.apply") : t("creatorCampaigns.join")}
            </Button>
          ) : null}
        </Card>

        {rankingCloses ? (
          <p className="px-1 text-sm text-zinc-600">{t("creatorCampaigns.ranking.closesAt", { date: rankingCloses })}</p>
        ) : null}

        {campaign.description ? (
          <Card className="p-4">
            <p className="mb-1 text-xs text-zinc-400">Descrição</p>
            <Markdown value={campaign.description} />
          </Card>
        ) : null}

        <OwnCampaignRanking key={status ?? "none"} campaignId={campaign.id} hideClosingNotice />
        {briefing ? <BriefingCard briefing={briefing} /> : null}
        {campaign.materials?.length ? <MaterialsCard materials={campaign.materials} /> : null}
      </div>
    </div>
  )
}

// Like the briefing, only for who takes part.
function MaterialsCard({ materials }: { materials: CampaignMaterial[] }) {
  const { t } = useI18n()
  return (
    <Card className="space-y-3 p-4">
      <p className="text-sm font-semibold text-zinc-900">{t("creatorCampaigns.briefing.materials")}</p>
      <ul className="space-y-1.5">
        {materials.map((item) => (
          <li key={item.id}>
            <a href={item.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm hover:bg-zinc-50">
              <Paperclip className="size-4 shrink-0 text-zinc-500" />
              <span className="min-w-0 flex-1 truncate">{item.fileName}</span>
              <span className="text-xs text-zinc-500">{fileSize(item.sizeBytes)}</span>
            </a>
          </li>
        ))}
      </ul>
    </Card>
  )
}

// Sent by the server only to who takes part (SELECTED or PARTICIPATING).
function BriefingCard({ briefing }: { briefing: CampaignBriefing }) {
  const { t } = useI18n()
  const mentions = (briefing.mandatoryMentions ?? []).map((m) => m.handle).filter((h): h is string => !!h)
  const sections = [
    { label: t("creatorCampaigns.briefing.deliverables"), items: briefingDeliverables(briefing) },
    { label: t("creatorCampaigns.briefing.do"), items: briefing.doList ?? [] },
    { label: t("creatorCampaigns.briefing.dont"), items: briefing.dontList ?? [] },
    { label: t("creatorCampaigns.briefing.categories"), items: briefing.productCategories ?? [] },
    { label: t("creatorCampaigns.briefing.hashtags"), items: briefing.mandatoryHashtags ?? [] },
    { label: t("creatorCampaigns.briefing.mentions"), items: mentions },
  ].filter((section) => section.items.length > 0)
  return (
    <Card className="space-y-3 p-4">
      <p className="text-sm font-semibold text-zinc-900">{t("creatorCampaigns.briefing")}</p>
      {sections.map((section) => (
        <div key={section.label}>
          <p className="mb-1 text-xs text-zinc-400">{section.label}</p>
          <ul className="list-disc space-y-0.5 pl-4 text-sm text-zinc-700">
            {section.items.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
    </Card>
  )
}
