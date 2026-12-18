"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { toast } from "@/components/ui/toast"
import { ApiError } from "@/lib/api/client"
import { useApi } from "@/lib/api/use-api"
import { SL, describeError, type ConnectResult } from "@/lib/meta-discovery/api"
import { youtubeCallbackBody, youtubeConnectError } from "@/lib/meta-discovery/youtube"

type State = { kind: "working" } | { kind: "error"; code: string; detail: string }

// Google redirects here with code/state (or error). The callback must run
// once: the login state is single-use.
export function YouTubeCallback() {
  const router = useRouter()
  const { signedIn, marcaId, request } = useApi()
  const [state, setState] = useState<State>({ kind: "working" })
  const sent = useRef(false)

  useEffect(() => {
    if (sent.current || !signedIn || !marcaId) return
    sent.current = true
    const body = youtubeCallbackBody(window.location.search)
    request<ConnectResult>("POST", `${SL}/youtube/callback`, body).then(
      (res) => {
        toast.add({ type: "success", title: "YouTube conectado", description: res.socialAccount?.username })
        router.replace("/settings?status=youtube_connected")
      },
      (err) => {
        const message = youtubeConnectError(err)
        const e = describeError(err)
        setState({ kind: "error", code: err instanceof ApiError ? err.code : e.code, detail: message ?? e.detail })
      }
    )
    // Once, with the session ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, marcaId, request])

  return (
    <div className="flex flex-1 items-start justify-center p-6">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-base font-semibold text-zinc-900">Conectando YouTube</h1>
        {!signedIn || !marcaId ? (
          <div className="mt-2 space-y-3">
            <p className="text-sm text-zinc-500">Aguardando sessão real e Marca ativa…</p>
            <Button variant="outline" render={<Link href="/settings" />}>
              Voltar para Configurações
            </Button>
          </div>
        ) : state.kind === "working" ? (
          <p className="mt-2 text-sm text-zinc-500">Finalizando login com o Google…</p>
        ) : (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-red-600">{state.detail}</p>
            <Button variant="outline" render={<Link href="/settings" />}>
              Voltar para Configurações
            </Button>
          </div>
        )}
      </Card>
    </div>
  )
}
