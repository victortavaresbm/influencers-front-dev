"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { platformMeta } from "@/components/integrations/store-platforms"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { entryBrandId, listMyEntries } from "@/lib/api/brand-entry"
import { listMyCoupons, usableCoupons, type CreatorCoupon } from "@/lib/api/creator-coupons"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"

// What the Creator does once in the Brand: the Coupon to share and where the
// Campaigns are. The Coupon starts counting moments after the acceptance, so
// an empty list says to look again.
export function EntryNextSteps({ address }: { address: string }) {
  const { t } = useI18n()
  const { request, requestIn } = useApi()
  const [coupons, setCoupons] = useState<CreatorCoupon[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    listMyEntries(request)
      .then((entries) => {
        const brandId = entryBrandId(entries, address)
        return brandId ? listMyCoupons(requestIn(brandId)) : []
      })
      .then(
        (list) => {
          if (cancelled) return
          setCoupons(usableCoupons(list))
          setError(null)
        },
        (err: unknown) => {
          if (!cancelled) setError(err)
        },
      )
    return () => {
      cancelled = true
    }
  }, [request, requestIn, address, attempt])

  const again = (
    <div>
      <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>{t("entry.next.refresh")}</Button>
    </div>
  )

  return (
    <Card className="grid gap-4 p-6" aria-label={t("entry.next.title")}>
      <h2 className="text-sm font-medium text-zinc-900">{t("entry.next.title")}</h2>
      <div className="grid gap-2">
        <h3 className="text-sm text-zinc-500">{t("entry.next.coupon")}</h3>
        {error ? (
          <>
            <p role="alert" className="text-sm text-red-600">{apiErrorMessage(t, error)}</p>
            {again}
          </>
        ) : coupons === null ? (
          <p className="text-sm text-zinc-500">{t("entry.next.couponLoading")}</p>
        ) : coupons.length === 0 ? (
          <>
            <p className="text-sm text-zinc-500">{t("entry.next.couponEmpty")}</p>
            {again}
          </>
        ) : (
          <>
            <ul className="grid gap-1">
              {coupons.map((coupon) => (
                <li key={coupon.id} className="flex flex-wrap items-baseline gap-2 text-sm">
                  <span className="font-mono text-base font-semibold text-zinc-900">{coupon.code}</span>
                  <span className="text-zinc-500">{platformMeta(coupon.platform).name}</span>
                  {coupon.discountPercent > 0 && (
                    <span className="text-zinc-500">{t("entry.next.discount", { percent: coupon.discountPercent })}</span>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-sm text-zinc-500">{t("entry.next.couponHelp")}</p>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" nativeButton={false} render={<Link href="/creator/opportunities" />}>{t("nav.opportunities")}</Button>
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/creator/campaigns" />}>{t("nav.myCampaigns")}</Button>
      </div>
    </Card>
  )
}
