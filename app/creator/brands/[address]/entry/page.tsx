"use client"
import { use, useCallback, useEffect, useState } from "react"
import { TopBar } from "@/components/layout/top-bar"
import { EntryPaymentForm } from "@/components/creator/entry-payment-form"
import { FinalAcceptanceAnswer } from "@/components/creator/final-acceptance-answer"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { getBrandEntry, entryStage, type BrandEntry } from "@/lib/api/brand-entry"
import { creatorTodo, loadLegalData, type StoredLegalData } from "@/lib/api/creator-legal-data"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"

type Loaded = { entry: BrandEntry; legal: StoredLegalData | null }

// The Creator's entry into one Brand: the step it is in, what is missing from
// the Creator, the Final Acceptance and the payment data (flow 3.2 to 3.4).
export default function CreatorBrandEntryPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = use(params)
  const { t } = useI18n()
  const { request, signedIn } = useApi()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<unknown>(null)

  const load = useCallback(async () => {
    try {
      const [entry, legal] = await Promise.all([getBrandEntry(request, address), loadLegalData(request)])
      setLoaded({ entry, legal })
      setError(null)
    } catch (err) {
      setError(err)
    }
  }, [request, address])

  useEffect(() => {
    if (!signedIn) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [signedIn, load])

  const retry = () => {
    setError(null)
    void load()
  }

  const stage = loaded ? entryStage(loaded.entry) : null
  const todo = loaded ? creatorTodo(loaded.legal) : []

  return (
    <div className="flex flex-1 flex-col">
      <TopBar title={t("entry.title")} subtitle={address} />
      <div className="mx-auto grid w-full max-w-2xl gap-4 p-6">
        {error ? (
          <Card className="grid gap-2 p-6">
            <p className="text-sm text-zinc-500">{t("entry.loadFailed")}</p>
            <p role="alert" className="text-xs text-red-600">{apiErrorMessage(t, error)}</p>
            <div>
              <Button variant="outline" size="sm" onClick={retry}>{t("marca.retry")}</Button>
            </div>
          </Card>
        ) : !loaded || !stage ? (
          <p className="text-sm text-zinc-500">{t("entry.loading")}</p>
        ) : (
          <>
            <Card className="grid gap-1 p-6" data-stage={stage}>
              <h2 className="text-sm text-zinc-500">{t("entry.stage.title")}</h2>
              <p className="text-base font-semibold text-zinc-900">{t(`entry.stage.${stage}` as MessageKey)}</p>
              {stage === "declined" && <p className="text-sm text-zinc-500">{t("entry.stage.declinedHelp")}</p>}
              {stage === "expired" && <p className="text-sm text-zinc-500">{t("entry.stage.expiredHelp")}</p>}
            </Card>

            {stage === "preparing" && (
              <Card className="grid gap-2 p-6" aria-label={t("entry.todo.title")}>
                <h2 className="text-sm font-medium text-zinc-900">{t("entry.todo.title")}</h2>
                {todo.length === 0 ? (
                  <p className="text-sm text-zinc-500">{t("entry.todo.none")}</p>
                ) : (
                  <ul className="grid gap-1 text-sm text-zinc-700">
                    {todo.map((code) => (
                      <li key={code} data-missing={code}>{t(`onboarding.missing.${code}` as MessageKey)}</li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-zinc-500">{t("entry.todo.brand")}</p>
              </Card>
            )}

            {loaded.entry.finalAcceptance && stage !== "preparing" && (
              <Card className="p-6">
                <h2 className="mb-3 text-sm font-medium text-zinc-900">{t("entry.summary.title")}</h2>
                <FinalAcceptanceAnswer address={address} entry={loaded.entry} onChanged={load} />
              </Card>
            )}

            {stage !== "linked" && (
              <Card className="p-6">
                <h2 className="mb-3 text-sm font-medium text-zinc-900">{t("entry.payment.title")}</h2>
                <EntryPaymentForm key={JSON.stringify(loaded.legal?.pix ?? null)} stored={loaded.legal} onSaved={load} />
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  )
}
