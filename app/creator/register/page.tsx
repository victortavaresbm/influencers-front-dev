"use client"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { meContext } from "@/lib/api/client"
import { loadCreatorRegistration } from "@/lib/api/creator-registration"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { toCreatorUser } from "@/lib/auth/brand-user"
import { afterRegistrationPath, keepInvite, keepReturn } from "@/lib/auth/creator-routing"
import { useI18n } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"

// Entry of the Creator registration, after the sign-up or the login: keeps
// the invite from the link, opens the account as a Creator (a Member keeps
// the same login) and sends it to the first pending step.
export default function CreatorRegisterPage() {
  const router = useRouter()
  const { t } = useI18n()
  const { signedIn, getToken } = useApi()
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    keepInvite(window.location.search, window.localStorage)
    keepReturn(window.location.search, window.sessionStorage)
  }, [])

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    meContext(getToken)
      .then((ctx) => loadCreatorRegistration(ctx))
      .then(
        (registration) => {
          if (cancelled) return
          const user = useAuthStore.getState().user
          useAuthStore.setState({ user: user && toCreatorUser(user), creatorRegistration: registration })
          router.replace(afterRegistrationPath(registration, window.sessionStorage))
        },
        (err: unknown) => {
          if (!cancelled) setError(err)
        }
      )
    return () => {
      cancelled = true
    }
  }, [signedIn, getToken, router, attempt])

  const retry = () => {
    setError(null)
    setAttempt((n) => n + 1)
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-50 p-6 text-center">
      {error ? (
        <>
          <p className="text-sm text-zinc-500">{t("creatorRegister.loadFailed")}</p>
          <p className="text-xs text-zinc-400">{apiErrorMessage(t, error)}</p>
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
