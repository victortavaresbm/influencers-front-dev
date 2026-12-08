"use client"
import { useEffect, useState } from "react"
import { SiInstagram, SiTiktok, SiYoutube } from "react-icons/si"
import type { IconType } from "react-icons"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { toast } from "@/components/ui/toast"
import { meContext } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api/errors"
import {
  NETWORK_LABEL,
  SETTINGS_SOCIAL_RETURN,
  SOCIAL_RETURN_KEY,
  accountsByNetwork,
  listSocialAccounts,
  socialConnectError,
  socialOptions,
  startConnect,
  type CreatorSocialAccount,
  type SocialNetwork,
} from "@/lib/api/social-accounts"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"

const NETWORK_ICON: Record<SocialNetwork, IconType> = { instagram: SiInstagram, tiktok: SiTiktok, youtube: SiYoutube }

const STATUS_LABEL: Record<CreatorSocialAccount["status"], MessageKey> = {
  connected: "settings.connected",
  lost: "settings.socialLost",
  disconnected: "settings.notConnected",
}

// The Creator's Social accounts from social-listening. Connecting runs the
// same OAuth as the registration; the return page brings the Creator back here.
export function CreatorSocialAccounts() {
  const { t } = useI18n()
  const { signedIn, getToken } = useApi()
  const [accounts, setAccounts] = useState<CreatorSocialAccount[] | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [opening, setOpening] = useState<SocialNetwork | null>(null)

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    meContext(getToken)
      .then(listSocialAccounts)
      .then(
        (data) => {
          if (!cancelled) setAccounts(data)
        },
        (err: unknown) => {
          if (!cancelled) setLoadError(err)
        }
      )
    return () => {
      cancelled = true
    }
  }, [signedIn, getToken])

  const connect = async (network: SocialNetwork) => {
    setOpening(network)
    try {
      const url = await startConnect(await meContext(getToken), network)
      window.sessionStorage.setItem(SOCIAL_RETURN_KEY, SETTINGS_SOCIAL_RETURN)
      window.location.assign(url)
    } catch (err) {
      setOpening(null)
      const key = socialConnectError(err)
      toast.add({
        type: "error",
        title: t("settings.socialConnectFailed", { name: NETWORK_LABEL[network] }),
        description: key ? t(key) : apiErrorMessage(t, err),
      })
    }
  }

  const blocked = !signedIn ? t("settings.socialRealAccountRequired") : null
  const ready = !blocked && accounts !== null
  const byNetwork = accountsByNetwork(accounts ?? [])

  return (
    <div className="space-y-3">
      {(blocked || loadError !== null) && (
        <p className="text-sm text-zinc-500">{blocked ?? apiErrorMessage(t, loadError)}</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {socialOptions().map(({ network }) => {
          const Icon = NETWORK_ICON[network]
          const name = NETWORK_LABEL[network]
          const account = byNetwork[network]
          const status = account?.status ?? "disconnected"
          return (
            <Card key={network} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700">
                  <Icon size={18} />
                </span>
                <Badge variant="outline">{ready ? t(STATUS_LABEL[status]) : "…"}</Badge>
              </div>
              <h2 className="mt-3 text-sm font-semibold text-zinc-900">{name}</h2>
              <p className="mt-1 text-sm text-zinc-500">
                {account && status !== "disconnected" ? `@${account.username}` : t("settings.integrationHelp", { name })}
              </p>
              {status !== "connected" && (
                <div className="mt-4">
                  <Button size="sm" disabled={!ready || opening !== null} onClick={() => connect(network)}>
                    {opening === network
                      ? t("creatorRegister.social.connecting")
                      : t(status === "lost" ? "settings.storeReconnect" : "settings.connectName", { name })}
                  </Button>
                </div>
              )}
            </Card>
          )
        })}
      </div>
    </div>
  )
}
