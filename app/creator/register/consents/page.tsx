"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApiError, meContext } from "@/lib/api/client"
import {
  consentsMissing,
  loadCurrentTerms,
  recordConsents,
  toConsents,
  type ConsentsForm,
  type TermsVersion,
} from "@/lib/api/creator-registration"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { afterRegistrationPath, BRAND_REGISTER_HOME } from "@/lib/auth/creator-routing"
import { useI18n } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"

type Field = "birthDate" | "terms"

// First registration step: birth date and terms (with the privacy notice).
// Marketing is a separate, optional box that starts unchecked. Age is never
// checked here: under 18 follows the same flow, with no warning.
export default function CreatorConsentsPage() {
  const router = useRouter()
  const { t } = useI18n()
  const { signedIn, getToken } = useApi()
  const [terms, setTerms] = useState<TermsVersion | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [termsLoad, setTermsLoad] = useState(0)
  // Coming back to this step shows what was already saved.
  const [form, setForm] = useState<ConsentsForm>(() => {
    const known = useAuthStore.getState().creatorRegistration
    return { birthDate: known?.birthDate ?? "", termsAccepted: false, marketing: known?.marketing ?? false }
  })
  const [invalid, setInvalid] = useState<Field[]>([])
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

  const reloadTerms = () => {
    setLoadError(null)
    setTerms(null)
    setTermsLoad((n) => n + 1)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const missing = consentsMissing(form)
    setInvalid(missing)
    if (missing.length > 0 || !terms) return
    setSaving(true)
    setSubmitError(null)
    try {
      const registration = await recordConsents(await meContext(getToken), toConsents(form, terms.version))
      useAuthStore.setState({ creatorRegistration: registration })
      router.replace(afterRegistrationPath(registration, window.sessionStorage))
    } catch (err) {
      if (err instanceof ApiError && err.code.startsWith("birth_date_")) setInvalid(["birthDate"])
      // Terms changed while the screen was open: show the new links and ask again.
      if (err instanceof ApiError && err.code === "terms_version_outdated") {
        setForm((current) => ({ ...current, termsAccepted: false }))
        reloadTerms()
      }
      setSubmitError(err)
    } finally {
      setSaving(false)
    }
  }

  const link = (href: string, label: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
      {label}
    </a>
  )

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-lg font-semibold text-zinc-900">{t("creatorRegister.consents.title")}</h1>
        <p className="mt-1 text-sm text-zinc-500">{t("creatorRegister.consents.subtitle")}</p>
        <p className="mt-1 text-sm text-zinc-500">
          {t("creatorRegister.brandInstead")}{" "}
          <Link href={BRAND_REGISTER_HOME} className="underline">
            {t("creatorRegister.brandInsteadLink")}
          </Link>
        </p>

        {loadError ? (
          <div className="mt-6 space-y-3">
            <p className="text-sm text-zinc-500">{apiErrorMessage(t, loadError)}</p>
            <Button variant="outline" onClick={reloadTerms}>
              {t("marca.retry")}
            </Button>
          </div>
        ) : (
          <form className="mt-6 space-y-5" onSubmit={submit} noValidate>
            <div className="space-y-2">
              <Label htmlFor="birthDate">{t("creatorRegister.consents.birthDate")}</Label>
              <Input
                id="birthDate"
                type="date"
                value={form.birthDate}
                aria-invalid={invalid.includes("birthDate")}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
              />
              {invalid.includes("birthDate") && (
                <p className="text-xs text-red-600">{t("creatorRegister.consents.birthDateRequired")}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label className="items-start font-normal leading-snug">
                <Checkbox
                  checked={form.termsAccepted}
                  aria-invalid={invalid.includes("terms")}
                  onCheckedChange={(checked) => setForm({ ...form, termsAccepted: checked === true })}
                />
                <span>
                  {t("creatorRegister.consents.acceptTerms")}{" "}
                  {terms && link(terms.termsUrl, t("creatorRegister.consents.termsLink"))}
                  {terms && <> · {link(terms.privacyUrl, t("creatorRegister.consents.privacyLink"))}</>}
                </span>
              </Label>
              {invalid.includes("terms") && <p className="text-xs text-red-600">{t("creatorRegister.consents.termsRequired")}</p>}
            </div>

            <Label className="items-start font-normal leading-snug">
              <Checkbox checked={form.marketing} onCheckedChange={(checked) => setForm({ ...form, marketing: checked === true })} />
              <span>{t("creatorRegister.consents.marketing")}</span>
            </Label>

            {submitError ? <p className="text-xs text-red-600">{apiErrorMessage(t, submitError)}</p> : null}

            <Button type="submit" className="w-full" disabled={saving || !terms}>
              {saving ? t("creatorRegister.consents.saving") : t("creatorRegister.consents.continue")}
            </Button>
          </form>
        )}
      </Card>
    </div>
  )
}
