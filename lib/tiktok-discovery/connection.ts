// The Marca's TikTok One connection on social-listening (TikTok API for
// Business). Pure pieces, so they run under `node --test`; the token and the
// app secret never reach the browser.
import { ApiError } from "../api/client"

export interface TikTokConnection {
  network: "tiktok"
  status: "connected" | "disconnected"
  // The TikTok One (TTO Creator Marketplace) account name.
  username?: string
  accountId?: string
  updatedAt?: string
}

// Where TikTok sends the browser back. social-listening's
// TIKTOK_BUSINESS_REDIRECT_URI must be <front origin> + this path, and the
// same URL must be an Advertiser redirect URL of the TikTok app.
export const TIKTOK_CALLBACK_PATH = "/settings/tiktok/callback"

// TikTok returns auth_code (and a copy in code) with the state. Without a code
// the authorization did not finish: it goes as an error, so the backend burns
// the state and answers "cancelled".
export function tiktokCallbackBody(search: string) {
  const params = new URLSearchParams(search)
  const code = params.get("auth_code") ?? params.get("code") ?? ""
  const error = params.get("error") ?? (code ? "" : "access_denied")
  return { code, state: params.get("state") ?? "", error }
}

const MESSAGES: Record<string, string> = {
  tiktok_login_cancelled: "A autorização no TikTok não foi concluída. Tente conectar de novo quando quiser.",
  tiktok_login_failed: "O TikTok não aceitou a autorização. O código vale uma hora e só uma vez: conecte de novo.",
  tiktok_permission_missing:
    "O TikTok não liberou o acesso ao TikTok One. Autorize de novo marcando as permissões do Creator Marketplace. Se persistir, o TikTok ainda não habilitou o TikTok One para o app da plataforma.",
  tiktok_no_tto_account:
    "Nenhuma conta do TikTok One Creator Marketplace foi autorizada. Cadastre a Marca no TikTok One com o mesmo login e conecte de novo.",
  tiktok_unavailable: "O TikTok está indisponível agora. Tente de novo em instantes.",
  tiktok_account_not_offered: "Escolha uma das contas que a autorização liberou.",
  social_account_owned_by_other_brand: "Essa conta do TikTok One já está conectada a outra Marca.",
  pending_connection_expired: "A escolha da conta expirou. Volte às Configurações e conecte de novo.",
  pending_connection_not_found: "A escolha da conta não existe mais. Volte às Configurações e conecte de novo.",
  oauth_state_expired: "A autorização expirou. Volte às Configurações e conecte de novo.",
  oauth_state_used: "Essa autorização já foi usada. Volte às Configurações e conecte de novo.",
  oauth_state_missing: "A autorização não pôde ser confirmada. Volte às Configurações e conecte de novo.",
  oauth_state_mismatch: "A autorização não pôde ser confirmada. Volte às Configurações e conecte de novo.",
  forbidden: "Só o dono ou um gerente da Marca pode conectar o TikTok.",
  network_not_supported: "A conexão com o TikTok ainda não está disponível.",
}

// Message for a problem code of the connection; null falls back to the
// generic API message.
export function tiktokConnectError(err: unknown): string | null {
  return err instanceof ApiError ? (MESSAGES[err.code] ?? null) : null
}

export function tiktokConnectView(conn: TikTokConnection | null) {
  const connected = !!conn && conn.status === "connected"
  return {
    connected,
    actionLabel: connected ? "Reconectar" : "Conectar TikTok One",
    description: connected
      ? `Conta TikTok One ${conn.username ?? "conectada"}`
      : "Conecte a conta do TikTok One Creator Marketplace da Marca para buscar creators no TikTok.",
  }
}
