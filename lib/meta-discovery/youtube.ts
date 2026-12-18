// The Marca's YouTube connection on social-listening (Google login). Pure
// pieces, so they run under `node --test`; the token never reaches the browser.
import { ApiError } from "../api/client"

export interface YouTubeConnection {
  network: "youtube"
  status: "connected" | "disconnected"
  username?: string
  accountId?: string
  updatedAt?: string
}

// Where Google sends the browser back. social-listening's
// GOOGLE_BRAND_REDIRECT_URI must be <front origin> + this path.
export const YOUTUBE_CALLBACK_PATH = "/settings/youtube/callback"

// Only code, state and error leave the return URL; absent ones go as "".
export function youtubeCallbackBody(search: string) {
  const params = new URLSearchParams(search)
  return { code: params.get("code") ?? "", state: params.get("state") ?? "", error: params.get("error") ?? "" }
}

const MESSAGES: Record<string, string> = {
  youtube_login_cancelled: "Você cancelou o login com o Google. Tente conectar de novo quando quiser.",
  youtube_login_failed: "O Google não concluiu o login. Tente conectar de novo.",
  youtube_scopes_missing: "Faltou autorizar a leitura do YouTube. Conecte de novo e aceite todas as permissões.",
  youtube_channel_missing: "Essa conta do Google não tem um canal no YouTube. Escolha outra conta ou crie um canal.",
  youtube_unavailable: "O YouTube está indisponível agora. Tente de novo em instantes.",
  social_account_owned_by_other_brand: "Esse canal já está conectado a outra Marca.",
  oauth_state_expired: "O login expirou. Volte às Configurações e conecte de novo.",
  oauth_state_used: "Esse login já foi usado. Volte às Configurações e conecte de novo.",
  oauth_state_missing: "O login não pôde ser confirmado. Volte às Configurações e conecte de novo.",
  oauth_state_mismatch: "O login não pôde ser confirmado. Volte às Configurações e conecte de novo.",
  forbidden: "Só o dono ou um gerente da Marca pode conectar o YouTube.",
  network_not_supported: "A conexão com o YouTube ainda não está disponível.",
}

// Message for a problem code of the connection; null falls back to the
// generic API message.
export function youtubeConnectError(err: unknown): string | null {
  return err instanceof ApiError ? (MESSAGES[err.code] ?? null) : null
}

export function youtubeConnectView(conn: YouTubeConnection | null) {
  const connected = !!conn && conn.status === "connected"
  return {
    connected,
    actionLabel: connected ? "Reconectar" : "Conectar YouTube",
    description: connected
      ? `Canal ${conn.username ?? "conectado"}`
      : "Conecte o canal do YouTube da Marca para buscar creators no YouTube.",
  }
}
