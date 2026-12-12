"use client"
import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { SiInstagram, SiTiktok, SiYoutube } from "react-icons/si"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { meContext } from "@/lib/api/client"
import { loadCreatorRegistration, type CreatorRegistration } from "@/lib/api/creator-registration"
import { apiErrorMessage } from "@/lib/api/errors"
import {
  NETWORK_LABEL,
  SOCIAL_RETURN_KEY,
  listSocialAccounts,
  socialConnectError,
  socialOptions,
  socialStepState,
  startConnect,
  waitForActivation,
  type CreatorSocialAccount,
  type SocialNetwork,
} from "@/lib/api/social-accounts"
import { useApi } from "@/lib/api/use-api"
import { CONSENTS_PATH, SOCIAL_PATH, afterRegistrationPath } from "@/lib/auth/creator-routing"
import { useI18n } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"

const NETWORK_ICON: Record<SocialNetwork, React.ReactNode> = {
  instagram: <SiInstagram size={16} />,
  tiktok: <SiTiktok size={16} />,
  youtube: <SiYoutube size={16} />,
}

// Last registration step: at least one Social account. Connecting never
// activates the registration here; only identity's state does, so after a
// connection the step polls it and shows "finishing" meanwhile.
export default function CreatorSocialPage() {
  const router = useRouter()
  const { t } = useI18n()
  const { signedIn, getToken } = useApi()
  const [registration, setRegistration] = useState<CreatorRegistration | null>(null)
  const [accounts, setAccounts] = useState<CreatorSocialAccount[]>([])
  const [loaded, setLoaded] = useState(false)
  const [polling, setPolling] = useState(false)
  const [opening, setOpening] = useState<SocialNetwork | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [check, setCheck] = useState(0)

  const activate = useCallback(
    (next: CreatorRegistration) => {
      useAuthStore.setState({ creatorRegistration: next })
      router.replace(afterRegistrationPath(next, window.sessionStorage))
    },
    [router]
  )

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    ;(async () => {
      const ctx = await meContext(getToken)
      const [current, connected] = await Promise.all([loadCreatorRegistration(ctx), listSocialAccounts(ctx)])
      if (cancelled) return
      if (!current) return router.replace(CONSENTS_PATH)
      setRegistration(current)
      setAccounts(connected)
      setLoaded(true)
      const state = socialStepState(current, connected)
      if (state === "active") return activate(current)
      if (state !== "finishing") return
      setPolling(true)
      const last = await waitForActivation(async () => (await loadCreatorRegistration(ctx)) ?? current)
      if (cancelled) return
      setPolling(false)
      setRegistration(last)
      if (last.status === "active") activate(last)
    })().catch((err: unknown) => {
      if (!cancelled) setError(err)
    })
    return () => {
      cancelled = true
    }
  }, [signedIn, getToken, router, activate, check])

  const connect = async (network: SocialNetwork) => {
    setOpening(network)
    setError(null)
    try {
      const url = await startConnect(await meContext(getToken), network)
      window.sessionStorage.setItem(SOCIAL_RETURN_KEY, SOCIAL_PATH)
      window.location.assign(url)
    } catch (err) {
      setError(err)
      setOpening(null)
    }
  }

  const state = socialStepState(registration, accounts)
  const errorKey = socialConnectError(error)

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-lg font-semibold text-zinc-900">{t("creatorRegister.social.title")}</h1>
        <p className="mt-1 text-sm text-zinc-500">{t("creatorRegister.social.subtitle")}</p>

        {state === "finishing" ? (
          <div className="mt-6 space-y-3">
            <p className="text-sm text-zinc-700">
              {polling ? t("creatorRegister.social.finishing") : t("creatorRegister.social.finishingSlow")}
            </p>
            {!polling && (
              <Button variant="outline" onClick={() => setCheck((n) => n + 1)}>
                {t("creatorRegister.social.checkAgain")}
              </Button>
            )}
          </div>
        ) : !loaded && !error ? (
          <p className="mt-6 text-sm text-zinc-500">{t("creatorRegister.loading")}</p>
        ) : (
          <div className="mt-6 space-y-3">
            {socialOptions().map(({ network, recommended }) => (
              <div key={network} className="rounded-lg border border-zinc-200 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
                    {NETWORK_ICON[network]} {NETWORK_LABEL[network]}
                    {recommended && <Badge variant="outline">{t("creatorRegister.social.recommended")}</Badge>}
                  </div>
                  <Button size="sm" variant={recommended ? "default" : "outline"} disabled={opening !== null} onClick={() => connect(network)}>
                    {opening === network
                      ? t("creatorRegister.social.connecting")
                      : t("creatorRegister.social.connect", { network: NETWORK_LABEL[network] })}
                  </Button>
                </div>
                {recommended && (
                  <div className="mt-2 space-y-1 text-xs text-zinc-500">
                    <p>{t("creatorRegister.social.benefit")}</p>
                    <p>{t("creatorRegister.social.notProfessionalHint")}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {error ? <p className="mt-4 text-xs text-red-600">{errorKey ? t(errorKey) : apiErrorMessage(t, error)}</p> : null}
      </Card>
    </div>
  )
}
