"use client"

import { useCallback, useEffect, useState } from "react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { listCampaigns } from "@/lib/api/campaigns"
import {
  confirmDeliveryClaim,
  listDeliveryClaims,
  rejectDeliveryClaim,
  safeHttpsUrl,
  type DeliveryClaim,
  type DeliveryClaimStatus,
} from "@/lib/api/delivery-claims"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { type MessageKey, useI18n } from "@/lib/i18n"
import { CLAIM_FILTERS, campaignLabel, claimDay, creatorInitial, isEndedCampaign, isStaleClaim, withoutClaim, type CampaignLabel, type ClaimDecision } from "@/lib/scoring/delivery-claims"

const FILTER_LABEL: Record<DeliveryClaimStatus, MessageKey> = {
  PENDING: "settings.claims.filter.PENDING",
  CONFIRMED: "settings.claims.filter.CONFIRMED",
  REJECTED: "settings.claims.filter.REJECTED",
}

const EMPTY_LABEL: Record<DeliveryClaimStatus, MessageKey> = {
  PENDING: "settings.claims.empty.PENDING",
  CONFIRMED: "settings.claims.empty.CONFIRMED",
  REJECTED: "settings.claims.empty.REJECTED",
}

interface Loaded {
  marcaId: string | null
  status: DeliveryClaimStatus
  claims: DeliveryClaim[]
  error: unknown
}

// The Entregas the Creators signalled, for the Dono or Gestor to confirm or
// refuse. The Creator's comment and link are shown as plain text and as a
// link only when https; they never leave this component's state.
export function DeliveryClaimsPanel() {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [status, setStatus] = useState<DeliveryClaimStatus>("PENDING")
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [version, setVersion] = useState(0)
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map())
  const [statuses, setStatuses] = useState<ReadonlyMap<string, string>>(new Map())
  const [deciding, setDeciding] = useState<{ claim: DeliveryClaim; decision: ClaimDecision } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    listDeliveryClaims(request, status).then(
      (claims) => !cancelled && setLoaded({ marcaId, status, claims, error: null }),
      (err: unknown) => !cancelled && setLoaded({ marcaId, status, claims: [], error: err })
    )
    return () => {
      cancelled = true
    }
  }, [marcaId, request, status, version])

  // Campaign names and status are a nicety: without them the row says "unknown
  // Campaign" and no warning about an ended one.
  useEffect(() => {
    let cancelled = false
    listCampaigns(request, { size: 100 }).then(
      (page) => {
        if (cancelled) return
        setNames(new Map(page.items.flatMap((item) => (item.name ? [[item.id, item.name] as const] : []))))
        setStatuses(new Map(page.items.map((item) => [item.id, String(item.status)] as const)))
      },
      () => undefined
    )
    return () => {
      cancelled = true
    }
  }, [marcaId, request])

  const current = loaded?.marcaId === marcaId && loaded.status === status ? loaded : null

  const campaignText = (label: CampaignLabel) =>
    label.kind === "named" ? label.name : t(label.kind === "none" ? "settings.claims.noCampaign" : "settings.claims.unknownCampaign")

  const decide = useCallback(async () => {
    if (!deciding || busy) return
    const { claim, decision } = deciding
    setBusy(true)
    try {
      await (decision === "confirm" ? confirmDeliveryClaim : rejectDeliveryClaim)(request, claim.id)
      setLoaded((prev) => (prev ? { ...prev, claims: withoutClaim(prev.claims, claim.id) } : prev))
      toast.add({
        type: "success",
        title: t(decision === "confirm" ? "settings.claims.confirmed" : "settings.claims.rejected"),
        description: claim.deliveryName,
      })
    } catch (err) {
      if (isStaleClaim(apiErrorCode(err))) {
        toast.add({ type: "warning", title: t("settings.claims.stale"), description: claim.deliveryName })
        setVersion((value) => value + 1)
      } else {
        toast.add({ type: "error", title: apiErrorMessage(t, err), description: claim.deliveryName })
      }
    } finally {
      setBusy(false)
      setDeciding(null)
    }
  }, [busy, deciding, request, t])

  return (
    <Card className="p-0">
      <div className="space-y-3 p-5">
        <div>
          <h2 className="text-sm font-semibold text-zinc-900">{t("settings.claims.title")}</h2>
          <p className="mt-1 text-sm text-zinc-500">{t("settings.claims.help")}</p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("settings.claims.title")}>
          {CLAIM_FILTERS.map((option) => (
            <Button key={option} size="sm" variant={status === option ? "secondary" : "outline"} aria-pressed={status === option} onClick={() => setStatus(option)}>
              {t(FILTER_LABEL[option])}
            </Button>
          ))}
        </div>
      </div>
      {!current ? (
        <p className="px-5 pb-5 text-sm text-zinc-500">{t("settings.claims.loading")}</p>
      ) : current.error !== null ? (
        <p role="alert" className="px-5 pb-5 text-sm text-red-700">
          {apiErrorMessage(t, current.error)}
        </p>
      ) : current.claims.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-zinc-500">{t(EMPTY_LABEL[status])}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">{t("settings.claims.creator")}</TableHead>
              <TableHead>{t("settings.claims.delivery")}</TableHead>
              <TableHead>{t("settings.claims.campaign")}</TableHead>
              <TableHead>{t("settings.claims.date")}</TableHead>
              <TableHead>{t("settings.claims.comment")}</TableHead>
              {status === "PENDING" && <TableHead className="pr-5 text-right">{t("settings.claims.actions")}</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {current.claims.map((claim) => {
              const link = safeHttpsUrl(claim.linkUrl)
              const photo = safeHttpsUrl(claim.creatorPhotoUrl)
              const campaign = campaignText(campaignLabel(names, claim.campaignId))
              return (
                <TableRow key={claim.id}>
                  <TableCell className="whitespace-normal pl-5">
                    <span className="flex items-center gap-2">
                      <Avatar size="sm">
                        {photo && <AvatarImage src={photo} alt="" />}
                        <AvatarFallback>{creatorInitial(claim.creatorName)}</AvatarFallback>
                      </Avatar>
                      <span className="text-sm text-zinc-900">{claim.creatorName ?? t("settings.claims.noName")}</span>
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-normal break-words text-sm text-zinc-900">{claim.deliveryName}</TableCell>
                  <TableCell className="whitespace-normal break-words text-sm text-zinc-600">{campaign}</TableCell>
                  <TableCell className="text-sm text-zinc-600">{claimDay(claim.claimedAt)}</TableCell>
                  <TableCell className="max-w-48 whitespace-normal break-words text-sm text-zinc-600">
                    {/* Plain text only: the Creator wrote it. */}
                    <span>{claim.note ?? t("settings.claims.noComment")}</span>
                    {link && (
                      <a href={link} target="_blank" rel="noreferrer" className="mt-1 block truncate text-zinc-900 underline">
                        {t("settings.claims.openLink")}
                      </a>
                    )}
                  </TableCell>
                  {status === "PENDING" && (
                    <TableCell className="pr-5">
                      <span className="flex items-center justify-end gap-2 whitespace-nowrap">
                        <Button size="sm" variant="outline" onClick={() => setDeciding({ claim, decision: "reject" })}>
                          {t("settings.claims.reject")}
                        </Button>
                        <Button size="sm" onClick={() => setDeciding({ claim, decision: "confirm" })}>
                          {t("settings.claims.confirm")}
                        </Button>
                      </span>
                    </TableCell>
                  )}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      {deciding && (
        <Dialog open onOpenChange={(open) => !open && !busy && setDeciding(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t(deciding.decision === "confirm" ? "settings.claims.confirmTitle" : "settings.claims.rejectTitle")}</DialogTitle>
              <DialogDescription>{t(deciding.decision === "confirm" ? "settings.claims.confirmBody" : "settings.claims.rejectBody")}</DialogDescription>
            </DialogHeader>
            <p className="text-sm text-zinc-900">
              {deciding.claim.creatorName ?? t("settings.claims.noName")} · {deciding.claim.deliveryName} · {campaignText(campaignLabel(names, deciding.claim.campaignId))}
            </p>
            {deciding.decision === "confirm" && isEndedCampaign(statuses, deciding.claim.campaignId) && (
              <p role="note" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                {t("settings.claims.endedCampaign")}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => setDeciding(null)}>
                {t("settings.claims.cancel")}
              </Button>
              <Button disabled={busy} variant={deciding.decision === "reject" ? "destructive" : "default"} onClick={() => void decide()}>
                {t(deciding.decision === "confirm" ? "settings.claims.confirm" : "settings.claims.reject")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  )
}
