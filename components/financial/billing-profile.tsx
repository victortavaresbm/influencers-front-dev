"use client"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import { useBillingError } from "@/components/financial/closing-detail"
import { LEGAL_NAME_MAX } from "@/lib/api/admin"
import { formatCnpj, getBillingProfile, saveBillingProfile, type BillingProfile } from "@/lib/api/billing"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"

// What Asaas bills the Marca with, for the Dono.
export function BillingProfileCard() {
  const { t } = useI18n()
  const { request } = useApi()
  const errorMessage = useBillingError()
  // undefined while loading; null when the Platform has not configured it.
  const [profile, setProfile] = useState<BillingProfile | null | undefined>(undefined)
  const [form, setForm] = useState({ legalName: "", billingEmail: "" })
  // The error itself, translated on render: the read must not depend on the
  // language, or changing it would read again over what was typed.
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    getBillingProfile(request)
      .then((stored) => {
        if (!current) return
        setProfile(stored)
        if (stored) setForm({ legalName: stored.legalName, billingEmail: stored.billingEmail })
      })
      .catch((err: unknown) => current && setError(err))
    return () => {
      current = false
    }
  }, [request])

  const alert = error !== null && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMessage(error)}</p>
  if (profile === undefined) return alert || <p className="text-sm text-zinc-500">{t("billing.loading")}</p>
  if (profile === null) return <p className="text-sm text-zinc-500">{t("api.error.billingProfileRequired")}</p>

  const change = (patch: Partial<typeof form>) => {
    setForm((current) => ({ ...current, ...patch }))
    setError(null)
  }
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      const stored = await saveBillingProfile(request, form)
      setProfile(stored)
      setForm({ legalName: stored.legalName, billingEmail: stored.billingEmail })
      // Unconfirmed, the notice below asks to save again instead.
      if (stored.state === "synced") toast.add({ type: "success", title: t("billing.profile.saved") })
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="max-w-lg p-4">
      <form onSubmit={(event) => void save(event)} className="space-y-3">
        {profile.state === "pending_confirmation" && (
          <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{t("billing.profile.pending")}</p>
        )}
        <div className="space-y-1">
          <Label htmlFor="billing-cnpj">{t("billing.profile.cnpj")}</Label>
          <Input id="billing-cnpj" readOnly value={formatCnpj(profile.cnpj)} className="bg-zinc-50" />
          <p className="text-xs text-zinc-500">{t("billing.profile.cnpjHint")}</p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="billing-legal-name">{t("billing.profile.legalName")}</Label>
          <Input id="billing-legal-name" required readOnly={busy} maxLength={LEGAL_NAME_MAX} value={form.legalName} onChange={(e) => change({ legalName: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="billing-email">{t("billing.profile.email")}</Label>
          <Input id="billing-email" type="email" required readOnly={busy} value={form.billingEmail} onChange={(e) => change({ billingEmail: e.target.value })} />
        </div>
        {alert}
        <Button type="submit" size="sm" disabled={busy}>{t("billing.profile.save")}</Button>
      </form>
    </Card>
  )
}
