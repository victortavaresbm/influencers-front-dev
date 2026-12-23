"use client"

import { useEffect, useState } from "react"
import { Check, X } from "lucide-react"
import { platformMeta } from "@/components/integrations/store-platforms"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { couponChoice, findCode, searchStoreCoupons, type CouponMatch, type CouponSearch, type CouponStore } from "@/lib/api/coupon-search"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"

// Nuvemshop names a store by a number, which says nothing to the Brand.
const names = (stores: CouponStore[]) =>
  stores
    .map((store) => {
      const platform = platformMeta(store.platform).name
      return store.storeName && !/^\d+$/.test(store.storeName) ? `${platform} (${store.storeName})` : platform
    })
    .join(", ")

// Picks a coupon the stores already have. A typed code stays valid too: some
// platforms cannot list their coupons.
export function CouponPicker({ id, value, creatorId, disabled, onChange }: { id: string; value: string; creatorId: string; disabled?: boolean; onChange: (code: string) => void }) {
  const { t } = useI18n()
  const { request } = useApi()
  const [open, setOpen] = useState(false)
  const [found, setFound] = useState<{ query: string; search: CouponSearch } | null>(null)
  const [error, setError] = useState<{ query: string; cause: unknown } | null>(null)
  const query = value.trim()

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      searchStoreCoupons(request, query).then(
        (search) => {
          if (cancelled) return
          setFound({ query, search })
          setError(null)
        },
        (cause: unknown) => {
          if (!cancelled) setError({ query, cause })
        }
      )
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, query, request])

  const search = found?.search ?? null
  const failed = error?.query === query ? error : null
  const loading = open && !failed && found?.query !== query
  const exact = found?.query === query ? findCode(search, query) : null

  const pick = (match: CouponMatch) => {
    onChange(match.code.toUpperCase())
    setOpen(false)
    setFound({ query: match.code.toUpperCase(), search: { items: [match], unsupported: search?.unsupported ?? [], unavailable: search?.unavailable ?? [] } })
  }

  return (
    <div
      className="grid gap-2"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <div className="relative">
        <Input
          id={id}
          disabled={disabled}
          autoComplete="off"
          maxLength={25}
          className="pr-9 font-mono uppercase placeholder:font-sans placeholder:normal-case"
          placeholder={t("onboarding.coupon.placeholder")}
          value={value}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !open) return
            event.stopPropagation()
            setOpen(false)
          }}
          onChange={(event) => {
            setOpen(true)
            onChange(event.target.value)
          }}
        />
        {value && !disabled ? (
          <Button type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-1 -translate-y-1/2" aria-label={t("onboarding.coupon.clear")} onClick={() => onChange("")}>
            <X />
          </Button>
        ) : null}
      </div>

      {open ? (
        <div className="rounded-md border">
          {failed ? (
            <p role="alert" className="px-3 py-2 text-sm text-red-600">{apiErrorMessage(t, failed.cause)}</p>
          ) : loading ? (
            <p role="status" className="px-3 py-2 text-sm text-zinc-500">{t("onboarding.coupon.searching")}</p>
          ) : search && search.items.length > 0 ? (
            <ul aria-label={t("onboarding.coupon.results")} className="max-h-64 divide-y overflow-y-auto">
              {search.items.map((match) => {
                const choice = couponChoice(match, creatorId)
                const blocked = choice === "taken" || choice === "invalid"
                return (
                  <li key={match.code}>
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={() => pick(match)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted/50 focus-visible:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-mono text-sm">{match.code}</span>
                        {blocked ? <span className="block text-xs text-zinc-500">{t(choice === "taken" ? "onboarding.coupon.taken" : "onboarding.coupon.invalid")}</span> : null}
                      </span>
                      <span className="flex flex-wrap justify-end gap-1">
                        {match.stores.map((store) => (
                          <Badge key={store.connectionId} variant="outline" title={store.storeName ?? undefined}>{platformMeta(store.platform).name}</Badge>
                        ))}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="px-3 py-2 text-sm text-zinc-500">{t(query ? "onboarding.coupon.notFound" : "onboarding.coupon.none")}</p>
          )}
        </div>
      ) : null}

      {exact && !open ? (
        <p role="status" className="flex items-center gap-1.5 text-sm text-emerald-700">
          <Check size={14} aria-hidden /> {t("onboarding.coupon.foundIn", { stores: names(exact.stores) })}
        </p>
      ) : null}
      {search && search.unsupported.length > 0 ? (
        <p className="text-xs text-zinc-500">{t("onboarding.coupon.unsupported", { stores: names(search.unsupported) })}</p>
      ) : null}
      {search && search.unavailable.length > 0 ? (
        <p className="text-xs text-amber-700">{t("onboarding.coupon.unavailable", { stores: names(search.unavailable) })}</p>
      ) : null}
      <p className="text-xs text-zinc-500">{t("onboarding.coupon.checkStore")}</p>
    </div>
  )
}
