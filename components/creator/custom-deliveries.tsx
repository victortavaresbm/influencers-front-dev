"use client"

import { useEffect, useRef, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { listMyEntries } from "@/lib/api/brand-entry"
import {
  CLAIM_LINK_MAX,
  CLAIM_NOTE_MAX,
  canClaim,
  claimCustomDelivery,
  listCustomDeliveries,
  pointsFor,
  withClaim,
  type ClaimStatus,
  type CustomDelivery,
} from "@/lib/api/custom-deliveries"
import { ApiError } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { formatInteger } from "@/lib/format"
import { useI18n, type MessageKey } from "@/lib/i18n"

const NO_CAMPAIGN = "none"

const STATUS_KEY: Record<ClaimStatus, MessageKey> = {
  PENDING: "creatorDeliveries.status.PENDING",
  CONFIRMED: "creatorDeliveries.status.CONFIRMED",
  REJECTED: "creatorDeliveries.status.REJECTED",
}

const STATUS_CLASS: Record<ClaimStatus, string> = {
  PENDING: "bg-yellow-50 text-yellow-700",
  CONFIRMED: "bg-green-50 text-green-700",
  REJECTED: "bg-red-50 text-red-700",
}

interface Brand {
  id: string
  name: string
}

type Load =
  | { status: "loading" }
  | { status: "ready"; rows: CustomDelivery[] }
  | { status: "failed"; error: unknown }

// The Marca's Entregas personalizadas for the Creator, from the gamification
// only. Situation and Campaigns on offer are the server's; the requests carry
// the Marca picked here, as the Creator may be linked to several.
export function CustomDeliveries() {
  const { t } = useI18n()
  const { request, requestIn } = useApi()
  const [brands, setBrands] = useState<Brand[] | null>(null)
  const [brandId, setBrandId] = useState<string | null>(null)
  const [load, setLoad] = useState<Load>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  const [claiming, setClaiming] = useState<CustomDelivery | null>(null)
  // The Marca on screen now: a late answer for another one is dropped.
  const currentBrand = useRef<string | null>(null)

  useEffect(() => {
    currentBrand.current = brandId
  }, [brandId])

  useEffect(() => {
    let cancelled = false
    listMyEntries(request).then(
      (entries) => {
        if (cancelled) return
        const linked = entries.filter((entry) => entry.onboardingStatus === "linked").map((entry) => ({ id: entry.brandId, name: entry.name }))
        setBrands(linked)
        setBrandId((current) => current ?? linked[0]?.id ?? null)
      },
      (error: unknown) => !cancelled && setLoad({ status: "failed", error }),
    )
    return () => {
      cancelled = true
    }
  }, [request, attempt])

  useEffect(() => {
    if (!brandId) return
    let cancelled = false
    listCustomDeliveries(requestIn(brandId)).then(
      (rows) => !cancelled && setLoad({ status: "ready", rows }),
      (error: unknown) => !cancelled && setLoad({ status: "failed", error }),
    )
    return () => {
      cancelled = true
    }
  }, [requestIn, brandId, attempt])

  const chooseBrand = (id: string) => {
    setLoad({ status: "loading" })
    setBrandId(id)
  }

  // Reads the list again without blanking it: a 409 means it is stale.
  const refresh = () => {
    if (!brandId) return
    const asked = brandId
    listCustomDeliveries(requestIn(brandId)).then(
      (rows) => currentBrand.current === asked && setLoad({ status: "ready", rows }),
      () => undefined,
    )
  }

  const retry = () => {
    setLoad({ status: "loading" })
    setAttempt((n) => n + 1)
  }

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold text-zinc-900">{t("creatorDeliveries.title")}</h1>
        <p className="mt-1 text-sm text-zinc-500">{t("creatorDeliveries.help")}</p>
      </div>
      {brands && brands.length === 1 && (
        <p className="text-sm text-zinc-700">
          <span className="text-xs text-zinc-500">{t("creatorDeliveries.brand")}: </span>
          <span className="font-medium">{brands[0].name}</span>
        </p>
      )}
      {brands && brands.length > 1 && (
        <div className="flex items-center gap-2">
          <Label htmlFor="deliveries-brand" className="text-xs font-normal">
            {t("creatorDeliveries.brand")}
          </Label>
          <Select value={brandId} onValueChange={(next) => next && chooseBrand(next)}>
            <SelectTrigger id="deliveries-brand" className="w-56">
              <SelectValue>{(current) => brands.find((brand) => brand.id === current)?.name ?? ""}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {brands.map((brand) => (
                <SelectItem key={brand.id} value={brand.id}>
                  {brand.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  )

  let body: React.ReactNode
  if (load.status === "failed") {
    body = (
      <div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-zinc-500">
        {apiErrorMessage(t, load.error)}
        <Button variant="outline" size="sm" onClick={retry}>
          {t("creatorDeliveries.retry")}
        </Button>
      </div>
    )
  } else if (brands && brands.length === 0) {
    body = <p className="py-12 text-center text-sm text-zinc-500">{t("creatorDeliveries.noBrand")}</p>
  } else if (load.status === "loading") {
    body = <p className="py-12 text-center text-sm text-zinc-400">{t("creatorDeliveries.loading")}</p>
  } else if (load.rows.length === 0) {
    body = <p className="py-12 text-center text-sm text-zinc-500">{t("creatorDeliveries.empty")}</p>
  } else {
    body = (
      <ul className="grid gap-3">
        {load.rows.map((row) => (
          <li key={row.factTypeKey}>
            <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-zinc-900">{row.name}</p>
                <p className="mt-0.5 text-xs font-medium text-zinc-700">{t("creatorDeliveries.points", { count: formatInteger(row.points) })}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {row.lastClaim ? (
                    <Badge variant="outline" className={STATUS_CLASS[row.lastClaim.status]}>
                      {t(STATUS_KEY[row.lastClaim.status])}
                    </Badge>
                  ) : (
                    <span className="text-xs text-zinc-500">{t("creatorDeliveries.status.none")}</span>
                  )}
                  {row.lastClaim?.status === "REJECTED" && <span className="text-xs text-zinc-500">{t("creatorDeliveries.rejectedHint")}</span>}
                </div>
              </div>
              {canClaim(row) && (
                <Button size="sm" onClick={() => setClaiming(row)}>
                  {t(row.lastClaim ? "creatorDeliveries.claimAgain" : "creatorDeliveries.claim")}
                </Button>
              )}
            </Card>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="grid gap-5 p-6">
      {header}
      {body}
      {claiming && brandId && (
        <ClaimDialog
          key={claiming.factTypeKey}
          delivery={claiming}
          brandId={brandId}
          brandName={brands?.find((brand) => brand.id === brandId)?.name ?? ""}
          onClose={() => setClaiming(null)}
          onConflict={refresh}
          onSent={(claim) => {
            setLoad((prev) => (prev.status === "ready" ? { status: "ready", rows: withClaim(prev.rows, claiming.factTypeKey, claim) } : prev))
            setClaiming(null)
            toast.add({ type: "success", title: t("creatorDeliveries.sent"), description: claiming.name })
          }}
        />
      )}
    </div>
  )
}

function ClaimDialog({
  delivery,
  brandId,
  brandName,
  onClose,
  onSent,
  onConflict,
}: {
  delivery: CustomDelivery
  brandId: string
  brandName: string
  onClose: () => void
  onSent: (claim: Awaited<ReturnType<typeof claimCustomDelivery>>) => void
  // The server refused with a 409: the list is stale, so it is read again.
  onConflict: () => void
}) {
  const { t } = useI18n()
  const { requestIn } = useApi()
  const [note, setNote] = useState("")
  const [link, setLink] = useState("")
  const [campaignId, setCampaignId] = useState(NO_CAMPAIGN)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      onSent(await claimCustomDelivery(requestIn(brandId), delivery.factTypeKey, { note, link, campaignId: campaignId === NO_CAMPAIGN ? null : campaignId }))
    } catch (err) {
      setError(apiErrorMessage(t, err))
      if (err instanceof ApiError && err.status === 409) onConflict()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("creatorDeliveries.dialogTitle")}</DialogTitle>
          <DialogDescription>
            {brandName ? `${brandName} · ` : ""}
            {delivery.name} — {t("creatorDeliveries.dialogHelp")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="delivery-note">{t("creatorDeliveries.note")}</Label>
            <Textarea
              id="delivery-note"
              value={note}
              maxLength={CLAIM_NOTE_MAX}
              placeholder={t("creatorDeliveries.notePlaceholder")}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="delivery-link">{t("creatorDeliveries.link")}</Label>
            <Input
              id="delivery-link"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={link}
              maxLength={CLAIM_LINK_MAX}
              placeholder="https://"
              onChange={(event) => setLink(event.target.value)}
            />
            <p className="text-xs text-zinc-500">{t("creatorDeliveries.linkHelp")}</p>
          </div>
          {delivery.campaigns.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="delivery-campaign">{t("creatorDeliveries.campaign")}</Label>
              <Select value={campaignId} onValueChange={(next) => setCampaignId(next ?? NO_CAMPAIGN)}>
                <SelectTrigger id="delivery-campaign" className="w-full">
                  <SelectValue>
                    {(current) => (current === NO_CAMPAIGN ? t("creatorDeliveries.campaignNone") : (delivery.campaigns.find((c) => c.id === current)?.name ?? ""))}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CAMPAIGN}>{t("creatorDeliveries.campaignNone")}</SelectItem>
                  {delivery.campaigns.map((campaign) => (
                    <SelectItem key={campaign.id} value={campaign.id}>
                      {campaign.name} · {t("creatorDeliveries.points", { count: formatInteger(campaign.points) })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <p className="text-sm font-medium text-zinc-700">
            {t("creatorDeliveries.pointsChosen", { count: formatInteger(pointsFor(delivery, campaignId === NO_CAMPAIGN ? null : campaignId)) })}
          </p>
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {t("creatorDeliveries.cancel")}
          </Button>
          <Button disabled={busy} onClick={() => void submit()}>
            {t("creatorDeliveries.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
