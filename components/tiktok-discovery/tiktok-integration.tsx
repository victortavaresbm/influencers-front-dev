"use client"
import { useEffect, useState } from "react"
import { SiTiktok } from "react-icons/si"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { toast } from "@/components/ui/toast"
import { ApiError } from "@/lib/api/client"
import { SOCIAL_RETURN_KEY } from "@/lib/api/social-accounts"
import { useApi } from "@/lib/api/use-api"
import { safeAuthorizeUrl } from "@/lib/integrations/stores"
import { SL, describeError, formatDateTime } from "@/lib/meta-discovery/api"
import { tiktokConnectError, tiktokConnectView, type TikTokConnection } from "@/lib/tiktok-discovery/connection"

function failure(err: unknown) {
  const message = tiktokConnectError(err)
  if (message) return { code: err instanceof ApiError ? err.code : "unknown", detail: message }
  return describeError(err)
}

// Real TikTok One connection of the Marca through social-listening (TikTok
// API for Business). TikTok sends the browser back to /settings/tiktok/callback.
export function TikTokIntegration() {
  const { signedIn, marcaId, request } = useApi()
  const [conn, setConn] = useState<TikTokConnection | null>(null)
  const [error, setError] = useState<{ code: string; detail: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [reloads, setReloads] = useState(0)

  useEffect(() => {
    if (!signedIn || !marcaId) return
    let cancelled = false
    request<TikTokConnection>("GET", `${SL}/tiktok/connection`).then(
      (data) => {
        if (cancelled) return
        setConn(data)
        setError(null)
      },
      (err: unknown) => {
        if (!cancelled) setError(failure(err))
      }
    )
    return () => {
      cancelled = true
    }
  }, [signedIn, marcaId, request, reloads])

  const connect = async () => {
    setBusy(true)
    try {
      const start = await request<{ authorizeUrl?: string }>("POST", `${SL}/tiktok/connect`)
      const url = safeAuthorizeUrl(start?.authorizeUrl)
      if (!url) throw new Error("authorizeUrl inválida na resposta")
      // A Creator login left unfinished in this tab must not take this one.
      window.sessionStorage.removeItem(SOCIAL_RETURN_KEY)
      window.location.assign(url)
    } catch (err) {
      toast.add({ type: "error", title: "Não foi possível iniciar a conexão", description: failure(err).detail })
      setBusy(false)
    }
  }

  const disconnect = async () => {
    setBusy(true)
    try {
      await request("DELETE", `${SL}/tiktok/connection`)
      toast.add({ type: "success", title: "TikTok One desconectado" })
      setReloads((n) => n + 1)
    } catch (err) {
      toast.add({ type: "error", title: "Falha ao desconectar", description: failure(err).detail })
    } finally {
      setBusy(false)
    }
  }

  const blocked = !signedIn
    ? "Entre com conta real (Clerk) para conectar o TikTok."
    : !marcaId
      ? "Defina a Marca ativa acima para conectar o TikTok."
      : null
  const view = tiktokConnectView(conn)

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700">
          <SiTiktok size={18} />
        </span>
        {conn && <Badge variant="outline">{view.connected ? "Conectado" : "Não conectado"}</Badge>}
      </div>
      <h2 className="mt-3 text-sm font-semibold text-zinc-900">TikTok</h2>
      <p className="mt-1 text-sm text-zinc-500">
        {view.description}
        {view.connected && conn?.updatedAt && <span className="text-zinc-400"> · atualizado {formatDateTime(conn.updatedAt)}</span>}
      </p>
      {(blocked || error) && <p className="mt-2 text-xs text-red-600">{blocked ?? error!.detail}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" disabled={!!blocked || busy} onClick={connect}>
          {view.actionLabel}
        </Button>
        {view.connected && (
          <Button size="sm" variant="outline" disabled={busy} onClick={disconnect}>
            Desconectar
          </Button>
        )}
      </div>
    </Card>
  )
}
