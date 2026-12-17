"use client"

import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { DraftApply } from "@/components/forms/draft-apply"
import { SitePlayer } from "@/components/forms/site-player"
import { Button } from "@/components/ui/button"
import { ApiError } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api/errors"
import { loadPublicForm, type PublicApplicationForm, type PublicFormRef } from "@/lib/api/public-application-forms"
import { useApi } from "@/lib/api/use-api"
import { publicFormToForm, publicPageLock, type PublicViewer } from "@/lib/forms/public-page"
import { useI18n } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"

type Load = { status: "loading" } | { status: "ready"; page: PublicApplicationForm } | { status: "failed"; error: unknown }

// The form's public page as identity serves it: no token, so anyone opens it
// (architecture#49, rule 1). A visitor signs in to apply and comes back here;
// a signed-in Creator answers and sends through identity.
export function PublicLanding({ formRef }: { formRef: PublicFormRef }) {
  const { t } = useI18n()
  const pathname = usePathname()
  const user = useAuthStore((state) => state.user)
  const { signedIn } = useApi()
  const viewer: PublicViewer = !user ? "anonymous" : user.role === "brand" ? "brand" : "creator"
  const [load, setLoad] = useState<Load>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  const key = "formId" in formRef ? formRef.formId : formRef.campaignId
  const byCampaign = !("formId" in formRef)

  useEffect(() => {
    let cancelled = false
    const ref = byCampaign ? { campaignId: key } : { formId: key }
    loadPublicForm(process.env.NEXT_PUBLIC_API_URL ?? "", ref, window.location.search).then(
      (page) => !cancelled && setLoad({ status: "ready", page }),
      (error: unknown) => !cancelled && setLoad({ status: "failed", error }),
    )
    return () => {
      cancelled = true
    }
  }, [key, byCampaign, attempt])

  const back = (
    <Link href={user?.role === "brand" ? "/forms" : user ? "/creator/opportunities" : "/login"}>
      <Button variant="outline" size="sm">
        {t("pages.back")}
      </Button>
    </Link>
  )

  if (load.status === "loading") return <Centered>{null}</Centered>

  if (load.status === "failed") {
    const notFound = load.error instanceof ApiError && load.error.status === 404
    return (
      <Centered>
        <p className="text-sm text-zinc-500">{notFound ? t("forms.unavailable") : apiErrorMessage(t, load.error)}</p>
        {notFound ? null : (
          <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            {t("marca.retry")}
          </Button>
        )}
      </Centered>
    )
  }

  const { page } = load
  const lock = publicPageLock(page.notice, viewer, pathname, window.location.search, page.formId)

  // A Campaign not registered yet has no form to show.
  if (!page.content) {
    return (
      <Centered>
        <p className="text-sm text-zinc-500">{t(lock.message)}</p>
        <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
          {t("marca.retry")}
        </Button>
      </Centered>
    )
  }

  const form = publicFormToForm(page)
  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="sticky top-0 z-20 flex items-center justify-end border-b border-zinc-200 bg-background/90 px-4 py-3 backdrop-blur">
        {back}
      </header>
      {page.notice ? (
        <p role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
          {t(lock.message)}
          {lock.brandHref ? (
            <Link href={lock.brandHref} className="ml-2 font-medium underline">
              {t("forms.applyToBrand")}
            </Link>
          ) : null}
        </p>
      ) : null}
      {!lock.locked && signedIn && page.formId ? (
        <DraftApply
          formId={page.formId}
          campaignId={byCampaign ? key : undefined}
          terms={page.terms}
          onReload={() => setAttempt((n) => n + 1)}
        />
      ) : (
        // A demo login has no token: it only sees the page.
        <SitePlayer
          form={form}
          locked={lock.locked || !signedIn}
          lockMessage={t(lock.locked ? lock.message : "forms.loginToApply")}
          loginHref={lock.loginHref}
          preview={lock.preview}
        />
      )}
    </div>
  )
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-zinc-50 p-6 text-center">{children}</div>
}
