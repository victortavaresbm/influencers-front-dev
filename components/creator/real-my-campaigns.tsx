"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowUpRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { listMyEntries } from "@/lib/api/brand-entry"
import {
  leaveAction,
  leaveParticipation,
  listMyParticipations,
  participationHref,
  participationStatusKey,
  type OwnParticipation,
  type ParticipationStatus,
} from "@/lib/api/creator-campaigns"
import { apiErrorMessage } from "@/lib/api/errors"
import { hasOwnRanking, ownRankingHref } from "@/lib/campaigns/creator-ranking"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { useI18n } from "@/lib/i18n"

type Lists = { current: OwnParticipation[]; history: OwnParticipation[] }
type Load = { status: "loading" } | { status: "ready"; lists: Lists; linked: Set<string> } | { status: "failed"; error: unknown }

function statusClass(status: ParticipationStatus) {
  if (status === "PARTICIPATING") return "bg-green-50 text-green-700"
  if (status === "SELECTED") return "bg-zinc-900 text-white"
  if (status === "PENDING" || status === "AWAITING_LINK") return "bg-yellow-50 text-yellow-700"
  return "bg-zinc-100 text-zinc-600"
}

// The Creator's requests and participations from the services, in every
// Marca; the status is the server's (architecture#65). Withdrawing and
// leaving ask first, then the list is read again.
export function RealMyCampaigns() {
  const { t } = useI18n()
  const { request } = useApi()
  const [load, setLoad] = useState<Load>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  const [leaving, setLeaving] = useState<OwnParticipation | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    // The Marcas the Creator is linked to open the Campaign inside them.
    const linked = listMyEntries(request).then(
      (entries) => new Set(entries.filter((e) => e.onboardingStatus === "linked").map((e) => e.brandId)),
      () => new Set<string>(),
    )
    Promise.all([listMyParticipations(request), linked]).then(
      ([lists, brandIds]) => !cancelled && setLoad({ status: "ready", lists, linked: brandIds }),
      (error: unknown) => !cancelled && setLoad({ status: "failed", error }),
    )
    return () => {
      cancelled = true
    }
  }, [request, attempt])

  if (load.status === "loading") return <div className="py-16 text-center text-sm text-zinc-400">…</div>
  if (load.status === "failed") {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center text-sm text-zinc-500">
        {apiErrorMessage(t, load.error)}
        <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
          {t("marca.retry")}
        </Button>
      </div>
    )
  }

  const confirmLeave = async () => {
    if (!leaving) return
    setBusy(true)
    setMessage(null)
    try {
      const lists = await leaveParticipation(request, leaving.id)
      setLoad({ ...load, lists })
    } catch (error) {
      setMessage(apiErrorMessage(t, error))
    } finally {
      setBusy(false)
      setLeaving(null)
    }
  }

  const { current, history } = load.lists
  const action = leaving ? leaveAction(leaving.status) : null
  const row = (p: OwnParticipation) => {
    const leave = leaveAction(p.status)
    return (
      <div key={p.id} className="flex items-center gap-4 rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-xs font-bold text-white">
          {(p.brandName ?? "?").slice(0, 2).toUpperCase()}
        </div>
        <Link href={participationHref(p, load.linked)} className="group min-w-0 flex-1">
          <p className="line-clamp-1 text-sm font-semibold text-zinc-900 group-hover:underline">{p.campaignName}</p>
          <p className="text-xs text-zinc-400">
            {p.brandName ?? "—"} · {formatDateBR(p.updatedAt)}
          </p>
        </Link>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${statusClass(p.status)}`}>
          {t(participationStatusKey(p.status))}
        </span>
        {hasOwnRanking(p) ? (
          <Link href={ownRankingHref(p.id)}>
            <Button variant="outline" size="sm">{t("creatorCampaigns.ranking.view")}</Button>
          </Link>
        ) : null}
        {leave ? (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => setLeaving(p)}>
            {t(leave.label)}
          </Button>
        ) : (
          <ArrowUpRight size={14} className="text-zinc-300" />
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {message ? <p className="text-sm text-red-600">{message}</p> : null}
      {current.length === 0 && history.length === 0 ? (
        <div className="py-16 text-center text-sm text-zinc-400">{t("creatorCampaigns.empty")}</div>
      ) : null}
      {current.length > 0 ? <div className="space-y-3">{current.map(row)}</div> : null}
      {history.length > 0 ? (
        <div className="space-y-3">
          <p className="text-xs font-medium uppercase text-zinc-400">{t("creatorCampaigns.history")}</p>
          {history.map(row)}
        </div>
      ) : null}

      <Dialog
        open={leaving !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setLeaving(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{action ? t(action.label) : ""}</DialogTitle>
            <DialogDescription>{action && leaving ? t(action.confirm, { campaign: leaving.campaignName }) : ""}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setLeaving(null)}>
              {t("pages.cancel")}
            </Button>
            <Button disabled={busy} onClick={() => void confirmLeave()}>
              {action ? t(action.label) : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
