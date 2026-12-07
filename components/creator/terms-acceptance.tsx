"use client"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { ApiError, meContext, setTermsGate } from "@/lib/api/client"
import { acceptTerms, termsAcceptanceRequired } from "@/lib/api/creator-notices"
import { loadCurrentTerms, type TermsVersion } from "@/lib/api/creator-registration"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"

// Asks for the terms in force when the registration flags them pending or a
// Creator route answers terms_acceptance_required. The calls held by the gate
// go out again once the acceptance is recorded. It cannot be dismissed: the
// way out is accepting or logging out.
export function TermsAcceptance() {
  const { t } = useI18n()
  const { signedIn, getToken } = useApi()
  const pending = useAuthStore((s) => termsAcceptanceRequired(s.creatorRegistration))
  const [asked, setAsked] = useState(false)
  const waiting = useRef<((accepted: boolean) => void)[]>([])
  const [terms, setTerms] = useState<TermsVersion | null>(null)
  const [termsLoad, setTermsLoad] = useState(0)
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const open = pending || asked

  useEffect(() => {
    const held = waiting.current
    const unregister = setTermsGate(
      () =>
        new Promise<boolean>((resolve) => {
          held.push(resolve)
          setAsked(true)
        })
    )
    // Leaving the Creator app fails the held calls instead of hanging them.
    return () => {
      unregister()
      for (const resolve of held.splice(0)) resolve(false)
    }
  }, [])

  useEffect(() => {
    if (!open || !signedIn) return
    let cancelled = false
    meContext(getToken)
      .then((ctx) => loadCurrentTerms(ctx))
      .then(
        (current) => {
          if (!cancelled) setTerms(current)
        },
        (err: unknown) => {
          if (!cancelled) setError(err)
        }
      )
    return () => {
      cancelled = true
    }
  }, [open, signedIn, getToken, termsLoad])

  const release = (accepted: boolean) => {
    for (const resolve of waiting.current.splice(0)) resolve(accepted)
    setAsked(false)
    // A later version must be read again before it is accepted.
    setTerms(null)
    setChecked(false)
  }

  const retry = () => {
    setError(null)
    reloadTerms()
  }

  const reloadTerms = () => {
    setTerms(null)
    setChecked(false)
    setTermsLoad((n) => n + 1)
  }

  const accept = async () => {
    if (!terms || !checked) return
    setSaving(true)
    setError(null)
    try {
      const accepted = await acceptTerms(await meContext(getToken), terms.version)
      const registration = useAuthStore.getState().creatorRegistration
      if (registration) {
        useAuthStore.setState({ creatorRegistration: { ...registration, termsAcceptance: { required: false, version: accepted.version } } })
      }
      release(true)
    } catch (err) {
      // A newer version came out while the dialog was open: show it.
      if (err instanceof ApiError && err.code === "terms_version_outdated") reloadTerms()
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const logout = () => {
    release(false)
    useAuthStore.getState().logout()
  }

  const link = (href: string, label: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
      {label}
    </a>
  )

  return (
    <Dialog open={open} disablePointerDismissal>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t("creatorTerms.title")}</DialogTitle>
          <DialogDescription>{t("creatorTerms.subtitle")}</DialogDescription>
        </DialogHeader>

        {terms ? (
          <Label className="items-start font-normal leading-snug">
            <Checkbox checked={checked} onCheckedChange={(value) => setChecked(value === true)} />
            <span>
              {t("creatorRegister.consents.acceptTerms")} {link(terms.termsUrl, t("creatorRegister.consents.termsLink"))} ·{" "}
              {link(terms.privacyUrl, t("creatorRegister.consents.privacyLink"))}
            </span>
          </Label>
        ) : !error ? (
          <p className="text-zinc-500">{t("creatorTerms.loading")}</p>
        ) : null}

        {error ? <p className="text-xs text-red-600">{apiErrorMessage(t, error)}</p> : null}

        <DialogFooter>
          <Button variant="outline" onClick={logout} disabled={saving}>
            {t("creatorTerms.logout")}
          </Button>
          {terms ? (
            <Button onClick={accept} disabled={saving || !checked}>
              {saving ? t("creatorTerms.saving") : t("creatorTerms.accept")}
            </Button>
          ) : (
            <Button variant="outline" onClick={retry} disabled={!error}>
              {t("marca.retry")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
