"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { TermsAcceptance } from "@/components/creator/terms-acceptance"
import { SitePlayer, type RemoteDraft } from "@/components/forms/site-player"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import type { ApplicationDraft } from "@/lib/api/application-drafts"
import { askTermsAcceptance } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api/errors"
import type { PublicApplicationForm } from "@/lib/api/public-application-forms"
import { useApi } from "@/lib/api/use-api"
import { draftOrigin, draftScreen, openDraft, savePage, sendDraft, type DraftScreen, type DraftStop } from "@/lib/forms/application-draft"
import { publicFormToForm } from "@/lib/forms/public-page"
import type { FormAnswer } from "@/lib/mock-data/forms"
import { formatWaitDate } from "@/lib/crm/entry-funnel"
import { useI18n } from "@/lib/i18n"

type View = { status: "loading" } | DraftStop | { status: "draft"; draft: ApplicationDraft; screen: DraftScreen }

// The signed-in Creator answers the form on the public page through identity
// (architecture#49, flow 3): each page is saved, identity picks the next one,
// and the send carries the Brand's application terms accepted.
export function DraftApply({
  formId,
  campaignId,
  terms,
  onReload,
}: {
  formId: string
  campaignId?: string
  terms: PublicApplicationForm["terms"]
  // Reads the page again, for the current application terms.
  onReload: () => void
}) {
  const { t, locale } = useI18n()
  const { request } = useApi()
  const router = useRouter()
  const pathname = usePathname()
  const [view, setView] = useState<View>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  // The final page waiting for the terms, and the player's latest answers.
  const [confirm, setConfirm] = useState<string | null>(null)
  // The terms version ticked: a new one must be read again before it is accepted.
  const [accepted, setAccepted] = useState<number | null>(null)
  const checked = !!terms && accepted === terms.version
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const answers = useRef<FormAnswer[]>([])
  const [mount, setMount] = useState(0)

  // Read only in the browser, after the public page loaded.
  const calls = () => ({ request, askTerms: askTermsAcceptance, returnTo: pathname + window.location.search })

  useEffect(() => {
    let cancelled = false
    void openDraft({ request, askTerms: askTermsAcceptance, returnTo: pathname + window.location.search }, formId, campaignId, draftOrigin(window.location.search)).then(
      (opened) => {
        if (cancelled) return
        if (opened.status !== "draft") return setView(opened)
        const screen = draftScreen(opened.draft)
        answers.current = screen.answers
        setConfirm(screen.confirm ? opened.draft.currentPageId : null)
        setView({ status: "draft", draft: opened.draft, screen })
      },
    )
    return () => {
      cancelled = true
    }
  }, [request, formId, campaignId, pathname, attempt])

  useEffect(() => {
    if (view.status === "register") router.replace(view.href)
  }, [view, router])

  if (view.status !== "draft") {
    const retry = view.status === "retry" || view.status === "failed"
    const message =
      view.status === "in_review"
        ? t("forms.inReview")
        : view.status === "requested"
        ? t("forms.campaignRequested")
        : view.status === "blocked"
          ? t("forms.cannotApply")
          : view.status === "wait"
            ? view.retryAfter
              ? t("forms.reapplyWait", { date: formatWaitDate(view.retryAfter, locale) })
              : t("forms.reapplyWaitNoDate")
            : view.status === "not_found"
            ? t("forms.unavailable")
            : view.status === "retry"
              ? t("forms.campaignPending")
              : view.status === "closed"
                ? t(view.message)
                : view.status === "failed"
                  ? apiErrorMessage(t, view.error)
                  : null
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
        <TermsAcceptance />
        {message ? <p className="text-sm text-zinc-500">{message}</p> : null}
        {retry ? (
          <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            {t("marca.retry")}
          </Button>
        ) : null}
      </div>
    )
  }

  const { draft, screen } = view
  const reopen = (pageId: string, sent: boolean) => {
    setView({ ...view, screen: { pageId, history: [], answers: answers.current, confirm: false, shareNotice: !sent } })
    setMount((n) => n + 1)
  }

  const remote: RemoteDraft = {
    ...screen,
    advance: async (page, blockId, current) => {
      answers.current = current
      const target = draft.content.pages.find((item) => item.id === page.id)
      if (!target) return null
      const saved = await savePage(calls(), draft.id, target, current, blockId)
      if (saved.status === "invalid") return { invalid: saved.questionIds }
      if (saved.status !== "page") {
        setView(saved)
        return null
      }
      // The last page is saved: the terms come before the final page.
      if (draft.content.pages.find((item) => item.id === saved.pageId)?.final) {
        setError(null)
        setConfirm(saved.pageId)
        return null
      }
      return { pageId: saved.pageId }
    },
  }

  const send = async () => {
    if (!terms || !confirm || !checked) return
    setSending(true)
    setError(null)
    const result = await sendDraft(calls(), draft.id, terms.version, confirm)
    setSending(false)
    if (result.status === "sent" || result.status === "invalid") {
      setConfirm(null)
      reopen(result.pageId, result.status === "sent")
    } else if (result.status === "terms_outdated") {
      setError(t("api.error.termsOutdated"))
      onReload()
    } else if (result.status === "retry") {
      setError(t("forms.campaignPending"))
    } else if (result.status === "failed") {
      setError(apiErrorMessage(t, result.error))
    } else {
      setConfirm(null)
      setView(result)
    }
  }

  return (
    <>
      <TermsAcceptance />
      {screen.shareNotice ? (
        <p role="note" className="border-b border-zinc-200 bg-white px-4 py-2 text-center text-sm text-zinc-600">
          {t("forms.shareProfile")}
        </p>
      ) : null}
      <SitePlayer
        key={mount}
        form={publicFormToForm({ formId: draft.formId, version: draft.formVersion, notice: null, content: draft.content, terms: null })}
        remote={remote}
      />
      <Dialog open={confirm !== null} onOpenChange={(open) => !open && !sending && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("forms.applicationTerms")}</DialogTitle>
          </DialogHeader>
          {terms ? (
            <>
              <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-md border border-zinc-200 p-3 text-sm text-zinc-700">
                {terms.body}
              </div>
              <Label className="items-start font-normal leading-snug">
                <Checkbox checked={checked} onCheckedChange={(value) => setAccepted(value === true ? terms.version : null)} />
                <span>{t("forms.acceptApplicationTerms")}</span>
              </Label>
            </>
          ) : (
            <p className="text-sm text-zinc-500">{t("forms.noApplicationTerms")}</p>
          )}
          {error ? <p className="text-xs text-red-600">{error}</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)} disabled={sending}>
              {t("forms.back")}
            </Button>
            <Button onClick={send} disabled={!terms || !checked || sending}>
              {t("forms.send")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
