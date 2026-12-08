// The Creator's own Social accounts on the social-listening me class: start
// the OAuth login, finish it with what the network sent back, list them.
// Pure functions, so they run under `node --test` without Next. The token
// never reaches the browser: only the callback's code and state pass here.
import { safeAuthorizeUrl } from "../integrations/stores"
import { ApiError, apiFetch, type ApiContext } from "./client"
import type { CreatorRegistration } from "./creator-registration"
import type { MessageKey } from "../i18n"

export type SocialNetwork = "instagram" | "tiktok" | "youtube"

export interface CreatorSocialAccount {
  id: string
  network: SocialNetwork
  externalAccountId: string
  username: string
  status: "connected" | "disconnected" | "lost"
  updatedAt?: string
}

export interface CallbackBody {
  code?: string
  state?: string
  error?: string
}

const CREATOR_SL = "/v1/social-listening/me/creator"
export const CREATOR_SOCIAL_ACCOUNTS = `${CREATOR_SL}/social-accounts`

// Where the OAuth return page sends the Creator back (the step or the profile).
export const SOCIAL_RETURN_KEY = "wesell-social-return"

// Instagram first and recommended; TikTok and YouTube for whoever has no
// professional Instagram account.
const NETWORKS: SocialNetwork[] = ["instagram", "tiktok", "youtube"]

export const NETWORK_LABEL: Record<SocialNetwork, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" }

export function socialOptions() {
  return NETWORKS.map((network) => ({ network, recommended: network === "instagram" }))
}

export function isSocialNetwork(value: string): value is SocialNetwork {
  return (NETWORKS as string[]).includes(value)
}

export async function startConnect(ctx: ApiContext, network: SocialNetwork, fetchImpl: typeof fetch = fetch) {
  const res = await apiFetch<{ authorizeUrl?: string }>({ ...ctx, marcaId: null }, "POST", `${CREATOR_SL}/${network}/connect`, undefined, fetchImpl)
  const url = safeAuthorizeUrl(res?.authorizeUrl)
  if (!url) throw new ApiError(0, "invalid_authorize_url")
  return url
}

// Only code, state and error leave the return URL; anything else is dropped.
export function callbackBody(search: string): CallbackBody {
  const params = new URLSearchParams(search)
  const body: CallbackBody = {}
  for (const key of ["code", "state", "error"] as const) {
    const value = params.get(key)
    if (value) body[key] = value
  }
  return body
}

export async function finishConnect(ctx: ApiContext, network: SocialNetwork, body: CallbackBody, fetchImpl: typeof fetch = fetch) {
  const res = await apiFetch<{ socialAccount: CreatorSocialAccount }>({ ...ctx, marcaId: null }, "POST", `${CREATOR_SL}/${network}/callback`, body, fetchImpl)
  return res.socialAccount
}

export async function listSocialAccounts(ctx: ApiContext, fetchImpl: typeof fetch = fetch) {
  const res = await apiFetch<{ socialAccounts: CreatorSocialAccount[] }>({ ...ctx, marcaId: null }, "GET", CREATOR_SOCIAL_ACCOUNTS, undefined, fetchImpl)
  return res.socialAccounts ?? []
}

// Where Settings sends the Creator after the OAuth login: back on Integrations.
export const SETTINGS_SOCIAL_RETURN = "/creator/settings?section=integrations"

const STATUS_RANK: Record<CreatorSocialAccount["status"], number> = { connected: 0, lost: 1, disconnected: 2 }

// One account per network for the Settings cards: the connected one first,
// then a lost one (to reconnect); a network with none is null.
export function accountsByNetwork(accounts: CreatorSocialAccount[]) {
  const picked = Object.fromEntries(NETWORKS.map((network) => [network, null])) as Record<SocialNetwork, CreatorSocialAccount | null>
  for (const account of accounts) {
    if (!isSocialNetwork(account.network)) continue
    const current = picked[account.network]
    if (!current || STATUS_RANK[account.status] < STATUS_RANK[current.status]) picked[account.network] = account
  }
  return picked
}

// Guidance for the network codes the step explains; null falls back to the
// generic API message.
export function socialConnectError(err: unknown): MessageKey | null {
  if (!(err instanceof ApiError)) return null
  const reason = err.code.replace(/^(instagram|tiktok|youtube)_/, "")
  if (err.code === "instagram_not_professional") return "creatorRegister.social.error.notProfessional"
  if (err.code === "youtube_channel_missing") return "creatorRegister.social.error.noChannel"
  if (err.code === "invalid_oauth_state") return "creatorRegister.social.error.expired"
  if (reason === "login_cancelled") return "creatorRegister.social.error.cancelled"
  if (reason === "scopes_missing") return "creatorRegister.social.error.scopesMissing"
  if (reason === "unavailable") return "creatorRegister.social.error.unavailable"
  if (reason === "login_failed" || reason === "several_accounts") return "creatorRegister.social.error.failed"
  return null
}

// Only identity says the registration is active; a connection alone shows
// "finishing" while the facts reach it.
export function socialStepState(registration: CreatorRegistration | null, accounts: CreatorSocialAccount[]) {
  if (registration?.status === "active") return "active"
  return accounts.some((a) => a.status === "connected") ? "finishing" : "connect"
}

export const ACTIVATION_POLL = { attempts: 10, intervalMs: 2000 }

// Short polling of the registration: stops at active or after the limit,
// returning the last state seen.
export async function waitForActivation(
  load: () => Promise<CreatorRegistration>,
  { attempts = ACTIVATION_POLL.attempts, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), intervalMs = ACTIVATION_POLL.intervalMs } = {}
) {
  let last = await load()
  for (let i = 1; i < attempts && last.status !== "active"; i++) {
    await wait(intervalMs)
    last = await load()
  }
  return last
}
