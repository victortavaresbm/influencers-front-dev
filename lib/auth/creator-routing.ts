import type { CreatorRegistration, RegistrationStep } from "../api/creator-registration"

export const REGISTER_HOME = "/creator/register"
export const CONSENTS_PATH = `${REGISTER_HOME}/consents`
export const SOCIAL_PATH = `${REGISTER_HOME}/social`
export const CREATOR_APP_HOME = "/creator/dashboard"

// Personal and legal data share one screen.
const STEP_PATHS: Record<RegistrationStep, string> = {
  personal: `${REGISTER_HOME}/personal`,
  legalData: `${REGISTER_HOME}/personal`,
  socialAccount: SOCIAL_PATH,
}

export function isRegisterPath(pathname: string) {
  return pathname === REGISTER_HOME || pathname.startsWith(`${REGISTER_HOME}/`)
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

// Which app a real account opens after login. A Member (or an invited one)
// keeps the Brand app on the same login; it reaches the registration through
// REGISTER_HOME. Anyone else is a Creator, registered or about to be.
export function accountSide(account: { registration: CreatorRegistration | null; brands: number; invitations: number }) {
  if (account.brands > 0) return "brand"
  if (account.registration || account.invitations === 0) return "creator"
  return "brand"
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

export function afterSignUpUrl(invite: string | null) {
  return invite ? `${REGISTER_HOME}?${new URLSearchParams({ [INVITE_PARAM]: invite })}` : REGISTER_HOME
}

export function keepInvite(search: string, storage: InviteStorage) {
  const invite = inviteFrom(search)
  if (invite) storage.setItem(PENDING_INVITE_KEY, invite)
}

export function pendingInvite(storage: InviteStorage) {
  return storage.getItem(PENDING_INVITE_KEY)
}
