"use client"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { toast } from "@/components/ui/toast"
import { ApiError } from "@/lib/api/client"
import { useApi } from "@/lib/api/use-api"
import { SL, describeError, type ConnectResult, type PendingConnection } from "@/lib/meta-discovery/api"
import { tiktokCallbackBody, tiktokConnectError } from "@/lib/tiktok-discovery/connection"

type State =
  | { kind: "working" }
  | { kind: "pending"; pending: PendingConnection }
  | { kind: "error"; code: string; detail: string }

function failure(err: unknown): { code: string; detail: string } {
  const message = tiktokConnectError(err)
  const e = describeError(err)
  return { code: err instanceof ApiError ? err.code : e.code, detail: message ?? e.detail }
}

// TikTok redirects here with auth_code/state. The callback must run once: the
// authorization state and code are single-use.
export function TikTokCallback() {
  const router = useRouter()
  const { signedIn, marcaId, request } = useApi()
  const [state, setState] = useState<State>({ kind: "working" })
  const [busy, setBusy] = useState(false)
  const sent = useRef(false)

  const done = (name?: string) => {
    toast.add({ type: "success", title: "TikTok One conectado", description: name })
    router.replace("/settings?status=tiktok_connected")
  }

  useEffect(() => {
    if (sent.current || !signedIn || !marcaId) return
    sent.current = true
    request<ConnectResult>("POST", `${SL}/tiktok/callback`, tiktokCallbackBody(window.location.search)).then(
      (res) => {
        if (res.outcome === "pending_choice" && res.pendingConnection) setState({ kind: "pending", pending: res.pendingConnection })
        else done(res.socialAccount?.username)
      },
      (err) => setState({ kind: "error", ...failure(err) })
    )
    // Once, with the session ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, marcaId, request])

  const select = async (pendingId: string, accountId: string) => {
    setBusy(true)
    try {
      const res = await request<ConnectResult>("POST", `${SL}/tiktok/pending-connections/${pendingId}/select`, { accountId })
      done(res.socialAccount?.username)
    } catch (err) {
      setState({ kind: "error", ...failure(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-1 items-start justify-center p-6">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-base font-semibold text-zinc-900">Conectando TikTok One</h1>
        {!signedIn || !marcaId ? (
          <div className="mt-2 space-y-3">
            <p className="text-sm text-zinc-500">Aguardando sessão real e Marca ativa…</p>
            <Button variant="outline" render={<Link href="/settings" />}>
              Voltar para Configurações
            </Button>
          </div>
        ) : state.kind === "working" ? (
          <p className="mt-2 text-sm text-zinc-500">Finalizando a autorização com o TikTok…</p>
        ) : state.kind === "pending" ? (
          <div className="mt-3 space-y-2">
            <p className="text-sm text-zinc-500">O TikTok liberou mais de uma conta do TikTok One. Escolha a da Marca:</p>
            {state.pending.accounts.map((account) => (
              <Button
                key={account.id}
                variant="outline"
                className="w-full justify-start"
                disabled={busy}
                onClick={() => select(state.pending.id, account.id)}
              >
                {account.username}
              </Button>
            ))}
          </div>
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
