"use client"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { CouponTicket } from "@/components/ui/coupon-ticket"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { listCoupons, searchCouponAgain, type BrandCouponRow } from "@/lib/api/coupons"
import { brandCreatorsByIds, creatorLabel } from "@/lib/api/brand-creators"
import { apiErrorCode } from "@/lib/api/errors"
import { useActiveBrand } from "@/lib/api/marca"
import { useApi } from "@/lib/api/use-api"
import { canSearchAgain, couponStateBadge, shortId, storeAlertKey } from "@/lib/coupons/coupons"
import { useI18n } from "@/lib/i18n"
import type { ConnectionView } from "@/lib/integrations/stores"
import { cn } from "@/lib/utils"
import { couponErrorText, DATE_LOCALE, TONE_CLASS } from "./coupon-ui"

interface Loaded {
  marcaId: string
  items: BrandCouponRow[]
  nextCursor: string | null
  error: unknown
}

// The Creators' coupons of the Marca, newest first, ended ones included.
export function CreatorCouponsTable({ connections }: { connections: ConnectionView[] }) {
  const { t, locale } = useI18n()
  const { marcaId, request } = useApi()
  const brand = useActiveBrand()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [searching, setSearching] = useState<string | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    listCoupons(request).then(
      (page) => {
        if (!cancelled) setLoaded({ marcaId, items: page.items, nextCursor: page.nextCursor, error: null })
      },
      (err: unknown) => {
        if (!cancelled) setLoaded({ marcaId, items: [], nextCursor: null, error: err })
      }
    )
    return () => {
      cancelled = true
    }
  }, [marcaId, request])

  const current = loaded?.marcaId === marcaId ? loaded : null

  const loadMore = async () => {
    if (!current?.nextCursor) return
    const from = current
    setLoadingMore(true)
    try {
      const page = await listCoupons(request, from.nextCursor)
      setLoaded((prev) => (prev === from ? { ...prev, items: [...prev.items, ...page.items], nextCursor: page.nextCursor, error: null } : prev))
    } catch (err) {
      setLoaded((prev) => (prev === from ? { ...prev, error: err } : prev))
    } finally {
      setLoadingMore(false)
    }
  }

  // Back to the first page: the lookup may move more than the pressed row.
  const reload = useCallback(async () => {
    if (!marcaId) return
    try {
      const page = await listCoupons(request)
      setLoaded({ marcaId, items: page.items, nextCursor: page.nextCursor, error: null })
    } catch (err) {
      setLoaded((prev) => (prev?.marcaId === marcaId ? { ...prev, error: err } : prev))
    }
  }, [marcaId, request])

  const searchAgain = async (couponId: string) => {
    setSearching(couponId)
    try {
      await searchCouponAgain(request, couponId)
      toast.add({ type: "success", title: t("coupons.searchAgain.started") })
      await reload()
    } catch (err) {
      toast.add({ type: "error", title: couponErrorText(t, err) })
      const code = apiErrorCode(err)
      if (code === "coupon_not_found" || code === "coupon_not_recheckable") await reload()
    } finally {
      setSearching(null)
    }
  }

  // Without the names the short id still shows.
  const creatorIds = [...new Set((current?.items ?? []).map((coupon) => coupon.creatorId))].join(",")
  useEffect(() => {
    if (!creatorIds) return
    let cancelled = false
    brandCreatorsByIds(request, creatorIds.split(",")).then(
      (creators) => {
        if (!cancelled) setNames(Object.fromEntries(creators.map((creator) => [creator.id, creatorLabel(creator)])))
      },
      () => undefined
    )
    return () => {
      cancelled = true
    }
  }, [request, creatorIds])

  const byId = useMemo(() => new Map(connections.map((c) => [c.id, c])), [connections])
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(DATE_LOCALE[locale], { dateStyle: "short" }), [locale])

  return (
    <div className="space-y-4">
      <Card className="p-0">
        {!current ? (
          <p className="p-6 text-sm text-zinc-500">{t("coupons.loading")}</p>
        ) : current.error !== null && current.items.length === 0 ? (
          <p className="p-6 text-sm text-zinc-500">{couponErrorText(t, current.error)}</p>
        ) : current.items.length === 0 ? (
          <div className="p-6">
            <p className="text-sm font-medium text-zinc-900">{t("coupons.emptyTitle")}</p>
            <p className="mt-1 text-sm text-zinc-500">{t("coupons.emptyHelp")}</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{t("coupons.codeLabel")}</TableHead>
                <TableHead>{t("coupons.creator")}</TableHead>
                <TableHead>{t("coupons.store")}</TableHead>
                <TableHead className="text-right">{t("coupons.discount")}</TableHead>
                <TableHead>{t("coupons.statusLabel")}</TableHead>
                <TableHead className="pr-4">{t("coupons.createdAt")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {current.items.map((coupon) => {
                const badge = couponStateBadge(coupon.state)
                const alert = storeAlertKey(coupon)
                return (
                  <TableRow key={coupon.id}>
                    <TableCell className="pl-4">
                      <CouponTicket code={coupon.code} />
                    </TableCell>
                    <TableCell>
                      {names[coupon.creatorId] ?? (
                        <span className="font-mono text-xs" title={coupon.creatorId}>
                          {shortId(coupon.creatorId)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="block max-w-48 truncate">{byId.get(coupon.connectionId)?.storeIdentifier ?? coupon.platform}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{coupon.discountPercent}%</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={cn(TONE_CLASS[badge.tone])}>
                        {t(badge.labelKey)}
                      </Badge>
                      {alert && <p className="mt-1 max-w-64 text-xs whitespace-normal text-amber-800">{t(alert)}</p>}
                      {canSearchAgain(coupon, brand?.role) && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="mt-1 block"
                          disabled={searching !== null}
                          onClick={() => void searchAgain(coupon.id)}
                        >
                          {t("coupons.searchAgain")}
                        </Button>
                      )}
                    </TableCell>
                    <TableCell className="pr-4 whitespace-nowrap">{dateFormat.format(new Date(coupon.createdAt))}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      {current && current.error !== null && current.items.length > 0 && (
        <p className="text-sm text-red-600">{couponErrorText(t, current.error)}</p>
      )}
      {current?.nextCursor && (
        <div className="flex justify-center">
          <Button variant="outline" disabled={loadingMore} onClick={() => void loadMore()}>
            {loadingMore ? t("coupons.loading") : t("coupons.loadMore")}
          </Button>
        </div>
      )}
    </div>
  )
}
