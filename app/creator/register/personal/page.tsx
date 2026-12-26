"use client"
import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { meContext } from "@/lib/api/client"
import {
  loadPersonalStep,
  personalMissing,
  personalStepError,
  savePersonalStep,
  type AddressForm,
  type PersonalField,
  type PersonalForm,
} from "@/lib/api/creator-registration"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { afterRegistrationPath, BRAND_REGISTER_HOME } from "@/lib/auth/creator-routing"
import type { CepPlace } from "@/lib/geo/cep"
import { useCep } from "@/lib/geo/use-cep"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"

const FIELD_ERROR: Record<PersonalField, MessageKey> = {
  fullName: "creatorRegister.personal.fullNameRequired",
  phone: "creatorRegister.personal.phoneInvalid",
  cpf: "creatorRegister.personal.cpfInvalid",
  address: "creatorRegister.personal.addressIncomplete",
  cnpjChoice: "creatorRegister.personal.cnpjChoiceRequired",
  cnpj: "creatorRegister.personal.cnpjInvalid",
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

// Personal data step: name and phone (identity), CPF, address and CNPJ
// (finance) on one screen. The legal data stays in this component's state
// only: never the auth store (persisted), localStorage, the console or Clerk.
export default function CreatorPersonalPage() {
  const router = useRouter()
  const { t } = useI18n()
  const { signedIn, getToken } = useApi()
  const [form, setForm] = useState<PersonalForm | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  // Each field shows the client check or the server's message for it.
  const [errors, setErrors] = useState<Partial<Record<PersonalField, MessageKey>>>({})
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)

  const fillAddress = useCallback(
    (update: <A extends CepPlace>(address: A) => A) =>
      setForm((current) => current && { ...current, address: update(current.address) }),
    []
  )
  const cep = useCep(fillAddress)

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    meContext(getToken)
      .then((ctx) => loadPersonalStep(ctx, useAuthStore.getState().creatorRegistration ?? null))
      .then(
        (loaded) => {
          if (!cancelled) setForm(loaded)
        },
        (err: unknown) => {
          if (!cancelled) setLoadError(err)
        }
      )
    return () => {
      cancelled = true
    }
  }, [signedIn, getToken, attempt])

  const retry = () => {
    setLoadError(null)
    setAttempt((n) => n + 1)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!form) return
    const missing = personalMissing(form)
    setErrors(Object.fromEntries(missing.map((field) => [field, FIELD_ERROR[field]])))
    if (missing.length > 0) return
    setSaving(true)
    setSubmitError(null)
    try {
      const registration = await savePersonalStep(await meContext(getToken), form)
      useAuthStore.setState({ creatorRegistration: registration })
      router.replace(afterRegistrationPath(registration, window.sessionStorage))
    } catch (err) {
      const mapped = personalStepError(err)
      if (mapped) setErrors({ [mapped.field]: mapped.key })
      else setSubmitError(err)
    } finally {
      setSaving(false)
    }
  }

  if (!form) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-50 p-6 text-center">
        {loadError ? (
          <>
            <p className="text-sm text-zinc-500">{t("creatorRegister.personal.loadFailed")}</p>
            <p className="text-xs text-zinc-400">{apiErrorMessage(t, loadError)}</p>
            <Button variant="outline" onClick={retry}>
              {t("marca.retry")}
            </Button>
          </>
        ) : (
          <p className="text-sm text-zinc-500">{t("creatorRegister.loading")}</p>
        )}
      </div>
    )
  }

  const set = (patch: Partial<PersonalForm>) => setForm((current) => current && { ...current, ...patch })
  const setAddress = (key: keyof AddressForm, value: string) => {
    setForm((current) => current && { ...current, address: { ...current.address, [key]: value } })
    if (key === "postalCode") void cep.search(value)
  }
  const fieldError = (field: PersonalField) =>
    errors[field] ? <p className="text-xs text-red-600">{t(errors[field])}</p> : null

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <Card className="w-full max-w-lg p-6">
        <h1 className="text-lg font-semibold text-zinc-900">{t("creatorRegister.personal.title")}</h1>
        <p className="mt-1 text-sm text-zinc-500">{t("creatorRegister.personal.subtitle")}</p>
        <p className="mt-1 text-sm text-zinc-500">
          {t("creatorRegister.brandInstead")}{" "}
          <Link href={BRAND_REGISTER_HOME} className="underline">
            {t("creatorRegister.brandInsteadLink")}
          </Link>
        </p>

        <form className="mt-6 space-y-5" onSubmit={submit} noValidate>
          <div className="space-y-2">
            <Label htmlFor="fullName">{t("creatorRegister.personal.fullName")}</Label>
            <Input
              id="fullName"
              autoComplete="name"
              value={form.fullName}
              aria-invalid={!!errors.fullName}
              onChange={(e) => set({ fullName: e.target.value })}
            />
            {fieldError("fullName")}
          </div>

          <div className="space-y-2">
            <Label htmlFor="phone">{t("creatorRegister.personal.phone")}</Label>
            <Input
              id="phone"
              type="tel"
              autoComplete="tel"
              value={form.phone}
              aria-invalid={!!errors.phone}
              onChange={(e) => set({ phone: e.target.value })}
            />
            <p className="text-xs text-zinc-500">{t("creatorRegister.personal.phoneHint")}</p>
            {fieldError("phone")}
          </div>

          <div className="space-y-2">
            <Label htmlFor="cpf">{t("creatorRegister.personal.cpf")}</Label>
            <Input
              id="cpf"
              inputMode="numeric"
              autoComplete="off"
              value={form.cpf}
              aria-invalid={!!errors.cpf}
              onChange={(e) => set({ cpf: e.target.value })}
            />
            {fieldError("cpf")}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("creatorRegister.personal.address")}</legend>
            <div className="grid grid-cols-2 gap-3">
              {ADDRESS_FIELDS.map(({ key, label, wide }) => (
                <div key={key} className={wide ? "col-span-2 space-y-1" : "space-y-1"}>
                  <Label htmlFor={key} className="text-xs font-normal">
                    {t(label)}
                  </Label>
                  <Input
                    id={key}
                    value={form.address[key]}
                    aria-invalid={!!errors.address && key !== "complement" && !form.address[key].trim()}
                    onChange={(e) => setAddress(key, e.target.value)}
                  />
                  {key === "postalCode" && cep.message && (
                    <p role="status" className="text-xs text-zinc-500">{t(cep.message)}</p>
                  )}
                </div>
              ))}
            </div>
            {fieldError("address")}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{t("creatorRegister.personal.cnpjQuestion")}</legend>
            <RadioGroup
              value={form.cnpjChoice}
              onValueChange={(value) => set({ cnpjChoice: value as PersonalForm["cnpjChoice"] })}
            >
              <Label className="font-normal">
                <RadioGroupItem value="has" />
                {t("creatorRegister.personal.hasCnpj")}
              </Label>
              <Label className="font-normal">
                <RadioGroupItem value="none" />
                {t("creatorRegister.personal.noCnpj")}
              </Label>
            </RadioGroup>
            {fieldError("cnpjChoice")}
            {form.cnpjChoice === "has" && (
              <div className="space-y-2">
                <Label htmlFor="cnpj">{t("creatorRegister.personal.cnpj")}</Label>
                <Input
                  id="cnpj"
                  autoComplete="off"
                  value={form.cnpj}
                  aria-invalid={!!errors.cnpj}
                  onChange={(e) => set({ cnpj: e.target.value })}
                />
                {fieldError("cnpj")}
              </div>
            )}
          </fieldset>

          {submitError ? <p className="text-xs text-red-600">{apiErrorMessage(t, submitError)}</p> : null}

          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? t("creatorRegister.personal.saving") : t("creatorRegister.personal.continue")}
          </Button>
        </form>
      </Card>
    </div>
  )
}
