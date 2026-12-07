"use client"
import { useEffect, useRef, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { meContext } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api/errors"
import { NETWORK_LABEL, SOCIAL_RETURN_KEY, callbackBody, finishConnect, isSocialNetwork, socialConnectError } from "@/lib/api/social-accounts"
import { useApi } from "@/lib/api/use-api"
import { SOCIAL_PATH } from "@/lib/auth/creator-routing"
import { useI18n } from "@/lib/i18n"

// The network redirects here with code/state (or error). Runs once: the
// login state is single-use. Only code, state and error go to the API.
export default function CreatorSocialCallbackPage() {
  const router = useRouter()
  const { t } = useI18n()
  const { signedIn, getToken } = useApi()
  const { network } = useParams<{ network: string }>()
  const [error, setError] = useState<unknown>(null)
  const sent = useRef(false)
  const known = isSocialNetwork(network)

  useEffect(() => {
    if (sent.current || !signedIn || !known) return
    sent.current = true
    meContext(getToken)
      .then((ctx) => finishConnect(ctx, network, callbackBody(window.location.search)))
      .then(
        () => {
          const back = window.sessionStorage.getItem(SOCIAL_RETURN_KEY)
          window.sessionStorage.removeItem(SOCIAL_RETURN_KEY)
          router.replace(back?.startsWith("/creator/") ? back : SOCIAL_PATH)
        },
        (err: unknown) => setError(err)
      )
  }, [signedIn, getToken, known, network, router])

  const errorKey = socialConnectError(error)

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-lg font-semibold text-zinc-900">
          {t("creatorRegister.social.callbackTitle", { network: known ? NETWORK_LABEL[network] : network })}
        </h1>
        {error || !known ? (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-red-600">
              {errorKey ? t(errorKey) : known ? apiErrorMessage(t, error) : t("creatorRegister.social.error.failed")}
            </p>
            <Button variant="outline" onClick={() => router.replace(SOCIAL_PATH)}>
              {t("creatorRegister.social.back")}
            </Button>
          </div>
        ) : (
          <p className="mt-2 text-sm text-zinc-500">{t("creatorRegister.social.callbackWorking")}</p>
        )}
      </Card>
    </div>
  )
}
