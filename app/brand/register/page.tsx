"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { EmailConfirmation } from "@/components/auth/email-confirmation"
import { clerkEnabled } from "@/lib/api/clerk"
import { meContext } from "@/lib/api/client"
import { loadCurrentTerms, type TermsVersion } from "@/lib/api/creator-registration"
import { apiErrorMessage } from "@/lib/api/errors"
import {
  emptyLeadBrandForm,
  leadBrandFieldError,
  leadBrandMissing,
  registerLeadBrand,
  termsChanged,
  toSignUpLeadBrand,
  type LeadBrandField,
  type LeadBrandForm,
} from "@/lib/api/lead-brand"
import { refreshMemberships, useMarcaStore } from "@/lib/api/marca"
import { useApi } from "@/lib/api/use-api"
import { withBrand } from "@/lib/auth/brand-user"
import { REGISTER_HOME } from "@/lib/auth/creator-routing"
import { forgetVisitOrigin, visitOrigin } from "@/lib/auth/visit-origin"
import { DISCOVERY_HREF } from "@/lib/discovery/routes"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"

const FIELD_MESSAGES: Record<LeadBrandField, MessageKey> = {
  brandName: "brandRegister.required",
  whatsapp: "brandRegister.required",
  website: "brandRegister.required",
  kind: "brandRegister.kindRequired",
  cnpj: "brandRegister.cnpjInvalid",
  terms: "creatorRegister.consents.termsRequired",
}

function readVisitOrigin() {
  try {
    return visitOrigin(window.sessionStorage)
  } catch {
    return null
  }
}

// The Brand sign-up, after the Brand sign-up in Clerk or the "Create Brand"
// action of the Creator app. The proxy already demands the session; name and
// e-mail come from the Clerk account. The User becomes the Owner of a new lead
// Marca, which opens in the Creators Search. CNPJ and WhatsApp stay only in
// this form's state.
export default function BrandRegisterPage() {
  const router = useRouter()
  const { t } = useI18n()
  const { signedIn, getToken } = useApi()
  const user = useAuthStore((s) => s.user)
  const activeCreator = useAuthStore((s) => s.creatorRegistration?.status === "active")
  const logout = useAuthStore((s) => s.logout)
  const [terms, setTerms] = useState<TermsVersion | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [termsLoad, setTermsLoad] = useState(0)
  const [form, setForm] = useState<LeadBrandForm>(emptyLeadBrandForm)
  const [invalid, setInvalid] = useState<LeadBrandField[]>([])
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    meContext(getToken)
      .then((ctx) => loadCurrentTerms(ctx))
      .then(
        (current) => {
          if (!cancelled) setTerms(current)
        },
        (err: unknown) => {
          if (!cancelled) setLoadError(err)
        }
      )
    return () => {
      cancelled = true
    }
  }, [signedIn, getToken, termsLoad])

  if (!user) return null

  const set = (patch: Partial<LeadBrandForm>) => setForm((current) => ({ ...current, ...patch }))

  const reloadTerms = () => {
    setLoadError(null)
    setTerms(null)
    setTermsLoad((n) => n + 1)
  }

  // emailJustVerified: the User confirmed the e-mail after email_not_verified,
  // and the same form goes again.
  const send = async (emailJustVerified: boolean) => {
    const missing = leadBrandMissing(form)
    setInvalid(missing)
    setSubmitError(null)
    if (missing.length > 0 || !terms) return
    setSaving(true)
    try {
      await registerLeadBrand(await meContext(getToken), toSignUpLeadBrand(form, terms.version, readVisitOrigin()), {
        refresh: () => refreshMemberships(getToken),
        select: (id) => useMarcaStore.getState().select(id),
        emailJustVerified,
      })
      try {
        forgetVisitOrigin(window.sessionStorage)
      } catch {
        // Storage blocked: nothing was kept.
      }
      // A Creator who came from its app switches to the Brand app here.
      const marca = useMarcaStore.getState()
      const active = marca.brands.find((brand) => brand.id.toLowerCase() === marca.marcaId) ?? null
      const current = useAuthStore.getState().user
      if (current) useAuthStore.setState({ user: withBrand({ ...current, role: "brand" }, active) })
      router.replace(DISCOVERY_HREF)
    } catch (err) {
      const field = leadBrandFieldError(err)
      if (field) setInvalid([field])
      // Terms changed while the form was open: show the new links and ask again.
      if (termsChanged(err)) {
        set({ termsAccepted: false })
        reloadTerms()
      }
      setSubmitError(err)
      setSaving(false)
    }
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    void send(false)
  }

  // A sign-up error about a field shows under it; the rest under the form.
  const submitField = leadBrandFieldError(submitError)
  const fieldError = (field: LeadBrandField) => {
    if (!invalid.includes(field)) return null
    const message = submitField === field ? apiErrorMessage(t, submitError) : t(FIELD_MESSAGES[field])
    return <p className="text-xs text-red-600">{message}</p>
  }

  const text = (field: "brandName" | "whatsapp" | "website" | "cnpj", props: React.ComponentProps<typeof Input>) => (
    <div className="space-y-2">
      <Label htmlFor={field}>{t(`brandRegister.${field}`)}</Label>
      <Input
        id={field}
        value={form[field]}
        aria-invalid={invalid.includes(field)}
        onChange={(e) => set({ [field]: e.target.value })}
        {...props}
      />
      {fieldError(field)}
    </div>
  )

  const link = (href: string, label: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
      {label}
    </a>
  )

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-lg font-semibold text-zinc-900">{t("brandRegister.title")}</h1>
        <p className="mt-1 text-sm text-zinc-500">{t("brandRegister.subtitle")}</p>

        {loadError ? (
          <div className="mt-6 space-y-3">
            <p className="text-sm text-zinc-500">{apiErrorMessage(t, loadError)}</p>
            <Button variant="outline" onClick={reloadTerms}>
              {t("marca.retry")}
            </Button>
          </div>
        ) : (
          <form className="mt-6 space-y-5" onSubmit={submit} noValidate>
            {text("brandName", { maxLength: 100, autoComplete: "organization" })}
            {text("whatsapp", { type: "tel", maxLength: 32, autoComplete: "tel" })}
            {text("website", { maxLength: 200, autoComplete: "url" })}

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t("brandRegister.kind")}</legend>
              <RadioGroup value={form.kind} onValueChange={(value) => set({ kind: value as LeadBrandForm["kind"] })}>
                <Label className="font-normal">
                  <RadioGroupItem value="brand" />
                  {t("brandRegister.kindBrand")}
                </Label>
                <Label className="font-normal">
                  <RadioGroupItem value="agency" />
                  {t("brandRegister.kindAgency")}
                </Label>
              </RadioGroup>
              {fieldError("kind")}
            </fieldset>

            {text("cnpj", { inputMode: "numeric", maxLength: 18, autoComplete: "off", placeholder: "00.000.000/0000-00" })}

            <div className="space-y-2">
              <Label className="items-start font-normal leading-snug">
                <Checkbox
                  checked={form.termsAccepted}
                  aria-invalid={invalid.includes("terms")}
                  onCheckedChange={(checked) => set({ termsAccepted: checked === true })}
                />
                <span>
                  {t("creatorRegister.consents.acceptTerms")}{" "}
                  {terms && link(terms.termsUrl, t("creatorRegister.consents.termsLink"))}
                  {terms && <> · {link(terms.privacyUrl, t("creatorRegister.consents.privacyLink"))}</>}
                </span>
              </Label>
              {fieldError("terms")}
            </div>

            <Label className="items-start font-normal leading-snug">
              <Checkbox checked={form.marketing} onCheckedChange={(checked) => set({ marketing: checked === true })} />
              <span>{t("creatorRegister.consents.marketing")}</span>
            </Label>

            {submitError && !submitField ? <p className="text-xs text-red-600">{apiErrorMessage(t, submitError)}</p> : null}
            {clerkEnabled ? <EmailConfirmation error={submitError} onConfirmed={() => void send(true)} /> : null}

            <Button type="submit" className="w-full" disabled={saving || !terms}>
              {saving ? t("brandRegister.saving") : t("brandRegister.submit")}
            </Button>
          </form>
        )}

        <div className="mt-6 flex gap-2">
          {activeCreator && (
            <Button variant="outline" size="sm" render={<Link href={REGISTER_HOME} />}>
              {t("brandRegister.backToCreator")}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={logout}>
            {t("nav.logout")}
          </Button>
        </div>
      </Card>
    </div>
  )
}
