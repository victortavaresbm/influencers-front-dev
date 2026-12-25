import type { CreatorRegistration, RegistrationStep } from "../api/creator-registration"

export const REGISTER_HOME = "/creator/register"
export const CONSENTS_PATH = `${REGISTER_HOME}/consents`
export const SOCIAL_PATH = `${REGISTER_HOME}/social`
export const CREATOR_APP_HOME = "/creator/dashboard"
// The Brand registration: a new login or one the account already has (a
// Creator's, say) lands here to create its Marca.
export const BRAND_REGISTER_HOME = "/brand/register"

// Personal and legal data share one screen.
const STEP_PATHS: Record<RegistrationStep, string> = {
  personal: `${REGISTER_HOME}/personal`,
  legalData: `${REGISTER_HOME}/personal`,
  socialAccount: SOCIAL_PATH,
}

function isUnder(home: string, pathname: string) {
  return pathname === home || pathname.startsWith(`${home}/`)
}

export function isRegisterPath(pathname: string) {
  return isUnder(REGISTER_HOME, pathname)
}

export function isBrandSignUpPath(pathname: string) {
  return isUnder(BRAND_REGISTER_HOME, pathname)
}

// The personal step saves the legal data in finance before identity records
// name and phone. So legalData without personal only means finance's fact is
// still on its way to identity: nothing left for the Creator to fill in.
function stepsLeft({ pendingSteps }: CreatorRegistration) {
  return pendingSteps.includes("personal") ? pendingSteps : pendingSteps.filter((step) => step !== "legalData")
}

// Where the Creator goes next: the consents step without a registration, the
// first pending step while incomplete, the Creator app once active. An
// incomplete one with no step left waits on the social step for activation.
export function registrationPath(registration: CreatorRegistration | null) {
  if (!registration) return CONSENTS_PATH
  if (registration.status === "active") return CREATOR_APP_HOME
  return STEP_PATHS[stepsLeft(registration)[0] ?? "socialAccount"]
}

// Where the Creator app sends the visitor, if anywhere. The proxy already
// demands a session, so a missing user only means ClerkBridge has not loaded
// it yet: the login is for a visitor Clerk reports as signed out, never for
// one still loading (a reload would lose the page).
export function creatorShellRedirect(state: {
  hasUser: boolean
  role?: string
  signedOut: boolean
  registration: CreatorRegistration | null | undefined
}) {
  if (!state.hasUser) return state.signedOut ? "/login" : null
  if (state.role !== "creator") return "/dashboard"
  if (state.registration !== undefined && state.registration?.status !== "active") return REGISTER_HOME
  return null
}

// Which app a real account opens on this page. The registration pages pick
// their own side: the Brand one is Brand, a Creator included; the Creator one
// is Creator, a Member included. Elsewhere a Member (or an invited one) keeps
// the Brand app on the same login, and anyone else is a Creator, registered
// or about to be.
export function accountSide(account: {
  registration: CreatorRegistration | null
  brands: number
  invitations: number
  pathname: string
}) {
  if (isBrandSignUpPath(account.pathname)) return "brand"
  if (isRegisterPath(account.pathname)) return "creator"
  if (account.brands > 0) return "brand"
  if (account.registration || account.invitations === 0) return "creator"
  return "brand"
}

// The sign-up opens as Creator unless the link asks for the Brand one
// (/signup?as=brand).
export type SignUpSide = "creator" | "brand"
const SIDE_PARAM = "as"

export function signUpSide(search: string): SignUpSide {
  return new URLSearchParams(search).get(SIDE_PARAM) === "brand" ? "brand" : "creator"
}

// The invite link (?invite=) crosses the Clerk sign-up in the redirect URL
// and waits in the browser until the Brand entry (#23) reads it.
const INVITE_PARAM = "invite"
const PENDING_INVITE_KEY = "wesell-pending-invite"
const MAX_INVITE_LENGTH = 512

type InviteStorage = Pick<Storage, "getItem" | "setItem">

export function inviteFrom(search: string) {
  const invite = new URLSearchParams(search).get(INVITE_PARAM)?.trim()
  return invite && invite.length <= MAX_INVITE_LENGTH ? invite : null
}

// The page that sent the person to the login (?return=), such as a public
// form, rides the sign-up like the invite and is opened once the Creator is
// active. Only an internal path counts: "//host" or "/\\host" leave the app.
const RETURN_PARAM = "return"
const PENDING_RETURN_KEY = "pending-return-path"

type ReturnStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

function internalPath(path: string | null | undefined) {
  return path && path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/\\") ? path : null
}

export function returnFrom(search: string) {
  return internalPath(new URLSearchParams(search).get(RETURN_PARAM))
}

function withQuery(path: string, query: Record<string, string | null>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value)
  const text = params.toString()
  return text ? `${path}?${text}` : path
}

// The sign-up link of each side; only the Creator side carries the return.
export function signUpHref(side: SignUpSide, returnTo: string | null) {
  return side === "brand" ? `/signup?${SIDE_PARAM}=brand` : withQuery("/signup", { [RETURN_PARAM]: returnTo })
}

// A Brand sign-up goes to the Brand registration; an invite and a return
// only matter to the Creator one, which joins the inviting Marca.
export function afterSignUpUrl(invite: string | null, side: SignUpSide = "creator", returnTo: string | null = null) {
  if (side === "brand") return BRAND_REGISTER_HOME
  return withQuery(REGISTER_HOME, { [INVITE_PARAM]: invite, [RETURN_PARAM]: internalPath(returnTo) })
}

export function keepReturn(search: string, storage: ReturnStorage) {
  const returnTo = returnFrom(search)
  if (returnTo) storage.setItem(PENDING_RETURN_KEY, returnTo)
}

// registrationPath, except that an active Creator goes back to the kept
// return, once, instead of the Creator app.
export function afterRegistrationPath(registration: CreatorRegistration | null, storage: ReturnStorage) {
  const path = registrationPath(registration)
  if (path !== CREATOR_APP_HOME) return path
  const kept = internalPath(storage.getItem(PENDING_RETURN_KEY))
  storage.removeItem(PENDING_RETURN_KEY)
  return kept ?? path
}

export function keepInvite(search: string, storage: InviteStorage) {
  const invite = inviteFrom(search)
  if (invite) storage.setItem(PENDING_INVITE_KEY, invite)
}

export function pendingInvite(storage: InviteStorage) {
  return storage.getItem(PENDING_INVITE_KEY)
}
