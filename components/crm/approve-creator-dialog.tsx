"use client"

import { useCallback, useEffect, useState } from "react"
import { AlertTriangle, Check } from "lucide-react"
import { platformMeta } from "@/components/integrations/store-platforms"
import { Button } from "@/components/ui/button"
import { CommissionRateHint } from "@/components/onboardings/commission-rate-hint"
import { CancelOnboardingDialog } from "@/components/onboardings/cancel-onboarding-dialog"
import { FinalAcceptancePanel } from "@/components/crm/final-acceptance-panel"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/components/ui/toast"
import { apiErrorMessage } from "@/lib/api/errors"
import { CreatorLegalData } from "@/components/crm/creator-legal-data"
import { ApplicationTab } from "@/components/crm/application-tab"
import { CouponPicker } from "@/components/crm/coupon-picker"
import { confirmManualCoupon, listOnboardingCoupons, recheckCoupon, type OnboardingCoupon } from "@/lib/api/coupons"
import { listBrandMembers, memberOptions, type BrandMember } from "@/lib/api/members"
import { cancelOnboarding, getOnboarding, updateOnboarding, type Onboarding } from "@/lib/api/onboardings"
import type { ConnectionView } from "@/lib/integrations/stores"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import {
  canRecheck,
  chooseBenefit,
  couponCodeInvalid,
  couponNoticeKey,
  detailsFromForm,
  formFromOnboarding,
  hasBenefit,
  isFinal,
  isMissing,
  manualConfirmationFor,
  replaceCoupon,
  reportedItems,
  shouldReload,
  type FillItem,
  type OnboardingForm,
} from "@/lib/onboardings/onboarding"

const BENEFITS = ["not_applicable", "shipping", "voucher"] as const
const NOTICES = ["email", "platform"] as const
const CONTRACTS = ["has_contract", "not_applicable"] as const

// The Brand fills the Creator's onboarding (flow 3.1). There is no Creator type
// and no agency: the Creator is a Creator. What is still missing is the
// server's list, shown as it comes; nothing here decides the onboarding is
// complete.
export function OnboardingSheet({
  onboardingId,
  creatorName,
  onOpenChange,
  onChanged,
}: {
  onboardingId: string | null
  creatorName?: string
  onOpenChange: (open: boolean) => void
  onChanged?: (onboarding: Onboarding) => void
}) {
  const { t } = useI18n()
  return (
    <Sheet open={onboardingId !== null} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 p-0">
        <SheetHeader className="border-b px-5 py-5 pr-14">
          <SheetTitle className="text-xl">{t("onboarding.title")}</SheetTitle>
          <SheetDescription>{creatorName ? `${creatorName} · ${t("onboarding.help")}` : t("onboarding.help")}</SheetDescription>
        </SheetHeader>
        {onboardingId && <OnboardingForm key={onboardingId} id={onboardingId} onClose={() => onOpenChange(false)} onChanged={onChanged} />}
      </SheetContent>
    </Sheet>
  )
}

function OnboardingForm({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged?: (onboarding: Onboarding) => void }) {
  const { t } = useI18n()
  const { request } = useApi()
  const [onboarding, setOnboarding] = useState<Onboarding | null>(null)
  const [form, setForm] = useState<OnboardingForm | null>(null)
  const [coupons, setCoupons] = useState<OnboardingCoupon[]>([])
  const [loadError, setLoadError] = useState<unknown>(null)
  const [members, setMembers] = useState<BrandMember[]>([])
  const [connections, setConnections] = useState<ConnectionView[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [couponsError, setCouponsError] = useState(false)
  const [membersError, setMembersError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [rechecking, setRechecking] = useState<string | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [codeTouched, setCodeTouched] = useState(false)

  // Sales answers the store side; its failure leaves the list empty with a
  // small notice and never takes the whole sheet down.
  const loadCoupons = useCallback(
    async (code: string | undefined) => {
      setCouponsError(false)
      if (!code) {
        setCoupons([])
        return
      }
      try {
        setCoupons(await listOnboardingCoupons(request, id))
      } catch {
        setCoupons([])
        setCouponsError(true)
      }
    },
    [id, request],
  )

  const load = useCallback(async () => {
    let current: Onboarding
    try {
      current = await getOnboarding(request, id)
    } catch (err) {
      setLoadError(err)
      return
    }
    setOnboarding(current)
    setForm(formFromOnboarding(current))
    setLoadError(null)
    await loadCoupons(current.couponCode)
  }, [id, request, loadCoupons])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  useEffect(() => {
    let alive = true
    listBrandMembers(request).then(
      (list) => alive && setMembers(list),
      (err) => alive && setMembersError(err),
    )
    return () => {
      alive = false
    }
  }, [request])

  // Only names the stores: without it the coupons still show.
  useEffect(() => {
    let alive = true
    request<ConnectionView[]>("GET", "/v1/sales/marca/connections").then(
      (list) => alive && setConnections(list ?? []),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [request])

  // The stores answer after the save: brings the news without losing what is typed.
  const refresh = async () => {
    setRefreshing(true)
    try {
      const fresh = await getOnboarding(request, id)
      setOnboarding(fresh)
      await loadCoupons(fresh.couponCode)
      onChanged?.(fresh)
    } catch (err) {
      fail(err)
    } finally {
      setRefreshing(false)
    }
  }

  const fail = (err: unknown) => {
    toast.add({ type: "error", title: apiErrorMessage(t, err) })
    if (shouldReload(err)) void load()
  }

  const set = (patch: Partial<OnboardingForm>) => setForm((current) => (current ? { ...current, ...patch } : current))

  const save = async () => {
    if (!form || saving) return
    if (couponCodeInvalid(form.couponCode)) {
      setCodeTouched(true)
      return
    }
    setSaving(true)
    try {
      const saved = await updateOnboarding(request, id, detailsFromForm(form))
      setOnboarding(saved)
      setForm(formFromOnboarding(saved))
      await loadCoupons(saved.couponCode)
      toast.add({ type: "success", title: t("onboarding.saved") })
      onChanged?.(saved)
    } catch (err) {
      fail(err)
    } finally {
      setSaving(false)
    }
  }

  const confirm = async (couponId: string) => {
    setConfirming(couponId)
    try {
      const done = await confirmManualCoupon(request, couponId)
      setCoupons((current) => replaceCoupon(current, couponId, done.state))
      toast.add({ type: "success", title: t("onboarding.manual.confirmed") })
      // The readiness is the server's: bring its list again.
      const fresh = await getOnboarding(request, id)
      setOnboarding(fresh)
      onChanged?.(fresh)
    } catch (err) {
      fail(err)
      void loadCoupons(onboarding?.couponCode)
    } finally {
      setConfirming(null)
    }
  }

  const cancel = async () => {
    if (cancelling) return
    setCancelling(true)
    try {
      const done = await cancelOnboarding(request, id)
      toast.add({ type: "success", title: t("onboarding.cancel.done") })
      setCancelOpen(false)
      if (onboarding) {
        const closed: Onboarding = { ...onboarding, status: done.status, cancelledBy: done.cancelledBy }
        setOnboarding(closed)
        // What was typed and not saved is gone with it.
        setForm(formFromOnboarding(closed))
        setCoupons([])
        onChanged?.(closed)
      }
    } catch (err) {
      setCancelOpen(false)
      fail(err)
      // The Creator accepted or cancelled first: the lists are out of date too.
      if (onboarding && shouldReload(err)) onChanged?.(onboarding)
    } finally {
      setCancelling(false)
    }
  }

  const recheck = async (couponId: string) => {
    setRechecking(couponId)
    try {
      await recheckCoupon(request, couponId)
      toast.add({ type: "success", title: t("onboarding.coupon.rechecking") })
      await refresh()
    } catch (err) {
      fail(err)
    } finally {
      setRechecking(null)
    }
  }

  if (loadError) {
    return <p role="alert" className="px-5 py-4 text-sm text-red-600">{apiErrorMessage(t, loadError)}</p>
  }
  if (!onboarding || !form) {
    return (
      <div className="grid gap-3 px-5 py-4" aria-busy="true" aria-label={t("onboarding.loading")}>
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    )
  }

  const missing = onboarding.missing
  const reported = reportedItems(missing)
  const manual = manualConfirmationFor(missing, coupons)
  const storeName = (connectionId: string) => {
    const store = connections.find((item) => item.id === connectionId)
    if (!store) return connectionId.slice(0, 8)
    const platform = platformMeta(store.platform).name
    return store.storeIdentifier && !/^\d+$/.test(store.storeIdentifier) ? `${platform} (${store.storeIdentifier})` : platform
  }
  const locked = isFinal(onboarding.status)
  const roleLabel = (role: string) => (role === "owner" ? t("marca.roleOwner") : role === "manager" ? t("marca.roleManager") : role)
  const flag = (item: FillItem) => isMissing(item, missing)

  return (
    <Tabs defaultValue="fill" className="flex min-h-0 flex-1 flex-col gap-0">
      <TabsList className="mx-5 mt-3 h-auto! flex-none justify-start bg-zinc-100">
        <TabsTrigger value="fill" className="h-7 flex-none px-3">{t("onboarding.tab.fill")}</TabsTrigger>
        <TabsTrigger value="form" className="h-7 flex-none px-3">{t("onboarding.tab.form")}</TabsTrigger>
        <TabsTrigger value="final" className="h-7 flex-none px-3">{t("onboarding.tab.final")}</TabsTrigger>
      </TabsList>
      <TabsContent value="form" className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <ApplicationTab applicationId={onboarding.applicationId} />
      </TabsContent>
      <TabsContent value="final" className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <FinalAcceptancePanel
          onboarding={onboarding}
          onChanged={(next) => {
            setOnboarding(next)
            setForm(formFromOnboarding(next))
            onChanged?.(next)
          }}
        />
      </TabsContent>
      <TabsContent value="fill" className="flex min-h-0 flex-1 flex-col">
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-5 px-5 py-4">
          {onboarding.status === "closed" && (
            <p role="status" className="rounded-md border bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
              {t(`onboarding.closed.${onboarding.cancelledBy ?? "unknown"}` as MessageKey)}
            </p>
          )}
          <CreatorLegalData creatorId={onboarding.creatorId} />
          {onboarding.status !== "closed" && <section aria-label={t("onboarding.missing.title")} className="grid gap-2">
            <h3 className="text-sm font-medium text-zinc-900">{t("onboarding.missing.title")}</h3>
            {missing.length === 0 ? (
              <p className="flex items-center gap-1.5 text-sm text-emerald-700">
                <Check size={14} /> {t("onboarding.missing.none")}
              </p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {missing.map((code) => (
                  <li key={code} data-missing={code} className="flex items-center gap-1.5 text-amber-700">
                    <AlertTriangle size={14} aria-hidden /> {t(`onboarding.missing.${code}` as MessageKey)}
                  </li>
                ))}
              </ul>
            )}
            {reported.includes("store_not_connected") && (
              <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {t("onboarding.storeNotConnected")}
              </p>
            )}
            {reported.includes("commission_rate") && <CommissionRateHint />}
          </section>}

          {!locked && isMissing("coupon_manual_pending", missing) && (
            <section className="grid gap-2" aria-label={t("onboarding.manual.title")}>
              <h3 className="text-sm font-medium text-zinc-900">{t("onboarding.manual.title")}</h3>
              {couponsError && <p role="status" className="text-sm text-amber-700">{t("onboarding.manual.loadError")}</p>}
              {manual.length === 0 && <p className="text-sm text-zinc-500">{t("onboarding.manual.noList")}</p>}
              {manual.map((coupon) => (
                <div key={coupon.id} className="grid gap-2 rounded-md border px-3 py-2">
                  <p className="text-sm text-zinc-600">
                    {t("onboarding.manual.help", { store: storeName(coupon.connectionId), code: coupon.code })}
                  </p>
                  <Button type="button" size="sm" variant="outline" disabled={confirming === coupon.id} onClick={() => void confirm(coupon.id)}>
                    {t("onboarding.manual.confirm")}
                  </Button>
                </div>
              ))}
            </section>
          )}

          {coupons.length > 0 && (
            <section className="grid gap-2" aria-label={t("onboarding.coupon.stores")}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-zinc-900">{t("onboarding.coupon.stores")}</h3>
                <Button type="button" variant="ghost" size="sm" disabled={refreshing} onClick={() => void refresh()}>
                  {t("onboarding.coupon.refresh")}
                </Button>
              </div>
              <ul className="grid gap-1 text-sm text-zinc-600">
                {coupons.map((coupon) => (
                  <li key={coupon.id} className="flex items-center justify-between gap-2">
                    <span>
                      <span className="font-medium text-zinc-900">{storeName(coupon.connectionId)}</span>: {t(couponNoticeKey(coupon))}
                    </span>
                    {!locked && canRecheck(coupon) && (
                      <Button type="button" variant="outline" size="sm" disabled={rechecking !== null} onClick={() => void recheck(coupon.id)}>
                        {t("onboarding.coupon.recheck")}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Separator />
          <p className="text-xs text-zinc-500">{t("onboarding.requiredHint")}</p>

          <Field id="manager" required label={t("onboarding.manager.label")} help={t("onboarding.manager.help")} flagged={flag("manager")}>
            <Choose
              id="manager"
              disabled={locked || membersError !== null}
              value={form.managerMemberId}
              options={memberOptions(members, form.managerMemberId, roleLabel)}
              placeholder={t("onboarding.select")}
              onChange={(value) => set({ managerMemberId: value })}
            />
            {membersError !== null && (
              <p role="alert" className="text-sm text-red-600">{apiErrorMessage(t, membersError)}</p>
            )}
          </Field>

          <Field
            id="coupon-code"
            required
            label={t("onboarding.couponCode.label")}
            help={t("onboarding.couponCode.help")}
            flagged={flag("coupon_code")}
            error={codeTouched && couponCodeInvalid(form.couponCode) ? t("onboarding.error.invalidCouponCode") : undefined}
          >
            <CouponPicker
              id="coupon-code"
              creatorId={onboarding.creatorId}
              disabled={locked}
              value={form.couponCode}
              onChange={(couponCode) => {
                setCodeTouched(true)
                set({ couponCode })
              }}
            />
          </Field>

          <Field id="benefit" required label={t("onboarding.benefit.label")} help={t("onboarding.benefit.help")} flagged={flag("benefit")}>
            <Choose
              id="benefit"
              disabled={locked}
              value={form.benefitKind}
              options={BENEFITS.map((value) => ({ value, label: t(`onboarding.benefit.${value}` as MessageKey) }))}
              placeholder={t("onboarding.select")}
              onChange={(value) => setForm(chooseBenefit(form, value as OnboardingForm["benefitKind"]))}
            />
          </Field>

          {hasBenefit(form) && (
            <>
              <Field id="benefit-note" label={t("onboarding.benefitNote.label")} help={t("onboarding.benefitNote.help")}>
                <Input id="benefit-note" maxLength={1000} disabled={locked} value={form.benefitNote} onChange={(event) => set({ benefitNote: event.target.value })} />
              </Field>

              <Field id="notice" required label={t("onboarding.notice.label")} flagged={flag("notice_channel")}>
                <Choose
                  id="notice"
                  disabled={locked}
                  value={form.noticeChannel}
                  options={NOTICES.map((value) => ({ value, label: t(`onboarding.notice.${value}` as MessageKey) }))}
                  placeholder={t("onboarding.select")}
                  onChange={(value) => set({ noticeChannel: value as OnboardingForm["noticeChannel"] })}
                />
              </Field>
            </>
          )}

          <Field id="contract" required label={t("onboarding.contract.label")} flagged={isMissing("contract", missing)}>
            <Choose
              id="contract"
              disabled={locked}
              value={form.contractMode}
              options={CONTRACTS.map((value) => ({ value, label: t(`onboarding.contract.${value}` as MessageKey) }))}
              placeholder={t("onboarding.select")}
              onChange={(value) => set({ contractMode: value as OnboardingForm["contractMode"] })}
            />
          </Field>
        </div>
      </div>
      <SheetFooter className="flex-row justify-end gap-2 border-t px-5 py-3">
        {!locked && (
          <Button type="button" variant="ghost" className="mr-auto text-destructive hover:text-destructive" disabled={saving || cancelling} onClick={() => setCancelOpen(true)}>
            {t("onboarding.cancel.action")}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          {t("onboarding.close")}
        </Button>
        <Button type="submit" disabled={saving || locked}>
          {saving ? t("onboarding.saving") : t("onboarding.save")}
        </Button>
      </SheetFooter>
      <CancelOnboardingDialog
        open={cancelOpen}
        busy={cancelling}
        title={t("onboarding.cancel.title")}
        help={t("onboarding.cancel.help")}
        confirm={t("onboarding.cancel.action")}
        back={t("onboarding.cancel.back")}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => void cancel()}
      />
    </form>
      </TabsContent>
    </Tabs>
  )
}

function Field({
  id,
  label,
  help,
  flagged,
  required,
  error,
  children,
}: {
  id: string
  label: string
  help?: string
  flagged?: boolean
  required?: boolean
  error?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-1.5" data-flagged={flagged ? "true" : undefined}>
      <Label htmlFor={id} className={cn("gap-1", flagged && "text-amber-700")}>
        {label}
        {required && <span aria-hidden>*</span>}
      </Label>
      {help && <p className="text-sm text-zinc-500">{help}</p>}
      {children}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  )
}

function Choose({
  id,
  value,
  options,
  placeholder,
  disabled,
  onChange,
}: {
  id: string
  value: string
  options: { value: string; label: string }[]
  placeholder: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  return (
    <Select value={value} disabled={disabled} onValueChange={(next) => onChange(next ?? "")}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={placeholder}>
          {(current) => options.find((option) => option.value === current)?.label ?? <span className="text-muted-foreground">{placeholder}</span>}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

