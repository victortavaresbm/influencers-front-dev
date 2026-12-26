"use client"

import { useCallback, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/components/ui/toast"
import {
  PIX_KEY_TYPES,
  maskedPixLabel,
  paymentFormFrom,
  paymentMissing,
  paymentStepError,
  savePayment,
  type PaymentField,
  type PaymentForm,
  type StoredLegalData,
} from "@/lib/api/creator-legal-data"
import type { AddressForm } from "@/lib/api/creator-registration"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import type { CepPlace } from "@/lib/geo/cep"
import { useCep } from "@/lib/geo/use-cep"
import { useI18n, type MessageKey } from "@/lib/i18n"

const FIELD_ERROR: Record<PaymentField, MessageKey> = {
  civilName: "entry.payment.error.civilName",
  personType: "entry.payment.error.personType",
  corporateName: "entry.payment.error.corporateName",
  cnpj: "entry.payment.error.cnpj",
  pix: "entry.payment.error.pix",
  deliveryAddress: "entry.payment.error.deliveryAddress",
  address: "entry.payment.error.address",
  cnpjChoice: "entry.payment.error.cnpjChoice",
}

const ADDRESS_FIELDS: { key: keyof AddressForm; label: MessageKey; wide?: boolean }[] = [
  { key: "postalCode", label: "creatorRegister.personal.postalCode" },
  { key: "street", label: "creatorRegister.personal.street", wide: true },
  { key: "number", label: "creatorRegister.personal.number" },
  { key: "complement", label: "creatorRegister.personal.complement" },
  { key: "district", label: "creatorRegister.personal.district" },
  { key: "city", label: "creatorRegister.personal.city" },
  { key: "state", label: "creatorRegister.personal.state" },
]

// The payment block of the entry: civil name, person type (PJ adds CNPJ and
// corporate name), Pix and the delivery address. It lives in component state
// only, and the Pix field starts empty: finance answers the saved key masked.
export function EntryPaymentForm({ stored, onSaved }: { stored: StoredLegalData | null; onSaved: () => void }) {
  const { t } = useI18n()
  const { request } = useApi()
  const [form, setForm] = useState<PaymentForm>(() => paymentFormFrom(stored))
  const [errors, setErrors] = useState<Partial<Record<PaymentField, MessageKey>>>({})
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)
  const set = (patch: Partial<PaymentForm>) => setForm((current) => ({ ...current, ...patch }))
  const fillDelivery = useCallback(
    (update: <A extends CepPlace>(address: A) => A) =>
      setForm((current) => ({ ...current, deliveryAddress: update(current.deliveryAddress) })),
    []
  )
  const cep = useCep(fillDelivery)
  const setDelivery = (key: keyof AddressForm, value: string) => {
    setForm((current) => ({ ...current, deliveryAddress: { ...current.deliveryAddress, [key]: value } }))
    if (key === "postalCode") void cep.search(value)
  }
  const fieldError = (field: PaymentField) => (errors[field] ? <p className="text-xs text-red-600">{t(errors[field])}</p> : null)
  const pixSaved = maskedPixLabel(stored?.pix ?? null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    const missing = paymentMissing(form, stored)
    setErrors(Object.fromEntries(missing.map((field) => [field, FIELD_ERROR[field]])))
    setSubmitError(null)
    if (missing.length > 0 || !stored) return
    setSaving(true)
    try {
      await savePayment(request, form, stored)
      // The typed key leaves the form: from now on only the masked one shows.
      set({ pixKey: "" })
      toast.add({ type: "success", title: t("entry.payment.saved") })
      onSaved()
    } catch (err) {
      const mapped = paymentStepError(err)
      if (mapped) setErrors({ [mapped.field]: mapped.key })
      else setSubmitError(err)
    } finally {
      setSaving(false)
    }
  }

  const pixTypeLabel = (type: string) => t(`entry.payment.pix.${type}` as MessageKey)

  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <p className="text-sm text-zinc-500">{t("entry.payment.help")}</p>
      {!stored?.address && <p className="text-sm text-amber-700">{t("entry.payment.needsRegistration")}</p>}
      {fieldError("address")}
      {fieldError("cnpjChoice")}

      <div className="grid gap-1.5">
        <Label htmlFor="civilName">{t("entry.payment.civilName")}</Label>
        <Input id="civilName" autoComplete="off" value={form.civilName} aria-invalid={!!errors.civilName} onChange={(e) => set({ civilName: e.target.value })} />
        {fieldError("civilName")}
      </div>

      <fieldset className="grid gap-1.5">
        <legend className="text-sm font-medium">{t("entry.payment.personType")}</legend>
        <RadioGroup value={form.personType} onValueChange={(value) => set({ personType: value as PaymentForm["personType"] })}>
          <Label className="font-normal">
            <RadioGroupItem value="PF" />
            {t("entry.payment.pf")}
          </Label>
          <Label className="font-normal">
            <RadioGroupItem value="PJ" />
            {t("entry.payment.pj")}
          </Label>
        </RadioGroup>
        {fieldError("personType")}
      </fieldset>

      {form.personType === "PJ" && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="corporateName">{t("entry.payment.corporateName")}</Label>
            <Input id="corporateName" autoComplete="off" value={form.corporateName} aria-invalid={!!errors.corporateName} onChange={(e) => set({ corporateName: e.target.value })} />
            {fieldError("corporateName")}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="entry-cnpj">{t("entry.payment.cnpj")}</Label>
            <Input id="entry-cnpj" autoComplete="off" value={form.cnpj} aria-invalid={!!errors.cnpj} onChange={(e) => set({ cnpj: e.target.value })} />
            {fieldError("cnpj")}
          </div>
        </>
      )}

      <fieldset className="grid gap-1.5">
        <legend className="text-sm font-medium">{t("entry.payment.pixKey")}</legend>
        {pixSaved && <p className="text-sm text-zinc-700">{t("entry.payment.pixSaved", { pix: pixSaved })}</p>}
        <Label htmlFor="pixType" className="text-xs font-normal">
          {t("entry.payment.pixType")}
        </Label>
        <Select value={form.pixType} onValueChange={(next) => set({ pixType: (next ?? "") as PaymentForm["pixType"] })}>
          <SelectTrigger id="pixType" className="w-full">
            <SelectValue>{(current) => (current ? pixTypeLabel(String(current)) : "")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {PIX_KEY_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {pixTypeLabel(type)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          id="pixKey"
          aria-label={t("entry.payment.pixKey")}
          autoComplete="off"
          spellCheck={false}
          value={form.pixKey}
          aria-invalid={!!errors.pix}
          onChange={(e) => set({ pixKey: e.target.value })}
        />
        {pixSaved && <p className="text-xs text-zinc-500">{t("entry.payment.pixKeep")}</p>}
        {fieldError("pix")}
      </fieldset>

      <div className="grid gap-2">
        <Label className="font-normal">
          <Checkbox checked={form.receivesProducts} onCheckedChange={(checked) => set({ receivesProducts: checked === true })} />
          {t("entry.payment.receivesProducts")}
        </Label>
        {form.receivesProducts && (
          <>
            <p className="text-sm font-medium">{t("entry.payment.deliveryAddress")}</p>
            <div className="grid grid-cols-2 gap-3">
              {ADDRESS_FIELDS.map(({ key, label, wide }) => (
                <div key={key} className={wide ? "col-span-2 grid gap-1" : "grid gap-1"}>
                  <Label htmlFor={`delivery-${key}`} className="text-xs font-normal">
                    {t(label)}
                  </Label>
                  <Input
                    id={`delivery-${key}`}
                    value={form.deliveryAddress[key]}
                    onChange={(e) => setDelivery(key, e.target.value)}
                  />
                  {key === "postalCode" && cep.message && (
                    <p role="status" className="text-xs text-zinc-500">{t(cep.message)}</p>
                  )}
                </div>
              ))}
            </div>
            {fieldError("deliveryAddress")}
          </>
        )}
      </div>

      {submitError ? (
        <p role="alert" className="text-sm text-red-600">
          {apiErrorMessage(t, submitError)}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={saving}>
          {saving ? t("entry.payment.saving") : t("entry.payment.save")}
        </Button>
      </div>
    </form>
  )
}
