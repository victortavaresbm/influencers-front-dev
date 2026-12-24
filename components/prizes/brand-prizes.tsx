"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import { deliverPrize } from "@/lib/api/prizes"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { loadBrandPodium, markDelivered, type BrandPrizeItemView, type PodiumPositionView } from "@/lib/campaigns/prizes"
import { useI18n } from "@/lib/i18n"
import { PodiumList, PrizeInfo, PrizeStatusBadge, WinnerCell, prizeLabel } from "./podium"

// The Pódio of a closed Campaign for the Marca: who won what, and the
// confirmation that a physical or digital Prêmio was delivered. The caller
// renders it only once the Ranking is closed; an empty answer hides it.
export function BrandPrizes({ campaignId }: { campaignId: string }) {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [podium, setPodium] = useState<PodiumPositionView<BrandPrizeItemView>[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState<BrandPrizeItemView | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    loadBrandPodium(request, campaignId)
      .then((value) => {
        if (cancelled) return
        setPodium(value)
        setError(null)
      })
      .catch((err: unknown) => !cancelled && setError(apiErrorMessage(t, err)))
    return () => {
      cancelled = true
    }
    // t only formats the error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcaId, request, campaignId])

  async function confirm() {
    if (!asking || busy) return
    setBusy(true)
    try {
      const delivery = await deliverPrize(request, asking.id)
      setPodium((current) => (current ? markDelivered(current, delivery) : current))
      setAsking(null)
    } catch (err) {
      toast.add({ type: "error", title: apiErrorMessage(t, err) })
    } finally {
      setBusy(false)
    }
  }

  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (podium === null) return <p className="text-sm text-zinc-500">{t("prizes.loading")}</p>
  if (podium.length === 0) return null
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-zinc-900">{t("prizes.title")}</h2>
      <PodiumList
        podium={podium}
        renderItem={(item) => (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <WinnerCell item={item} />
              <PrizeInfo item={item} />
              <div className="flex items-center gap-3">
                <PrizeStatusBadge item={item} />
                {item.canDeliver ? (
                  <Button size="sm" variant="outline" onClick={() => setAsking(item)}>
                    {t("prizes.confirm")}
                  </Button>
                ) : null}
              </div>
            </div>
            {item.kind === "CASH" ? <p className="text-xs text-zinc-500">{t("prizes.cashNote")}</p> : null}
          </div>
        )}
      />
      <Dialog open={asking !== null} onOpenChange={(open) => !open && !busy && setAsking(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("prizes.confirm.title")}</DialogTitle>
            <DialogDescription>
              {asking ? t("prizes.confirm.body", { name: asking.creatorName, prize: prizeLabel(asking) }) : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setAsking(null)}>
              {t("prizes.confirm.cancel")}
            </Button>
            <Button disabled={busy} onClick={confirm}>
              {t("prizes.confirm.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
