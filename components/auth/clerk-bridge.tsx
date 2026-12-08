"use client"
import { useEffect, useMemo, useRef } from "react"
import { useAuth, useClerk, useUser } from "@clerk/nextjs"
import { ApiAuthProvider, type ApiAuth } from "@/lib/api/use-api"
import { GATEWAY_TOKEN_TEMPLATE } from "@/lib/api/clerk"
import { meContext } from "@/lib/api/client"
import { loadCreatorRegistration } from "@/lib/api/creator-registration"
import { probeAdmin } from "@/lib/api/admin"
import { refreshMemberships, useActiveBrand, useMarcaStore } from "@/lib/api/marca"
import { useAuthStore } from "@/lib/stores/auth"
import { isRealUser, toBrandUser, toCreatorUser, withBrand, type ClerkAccount } from "@/lib/auth/brand-user"
import { accountSide, isRegisterPath } from "@/lib/auth/creator-routing"

export { isRealUser }

// Loads the account's Marcas and Creator registration and picks its app. A
// failed load keeps the Brand app, whose gate shows the error and a retry.
// On the registration pages the account is a Creator, a Member included.
async function openAccount(account: ClerkAccount, getToken: () => Promise<string | null>) {
  const [, registration, adminAccess] = await Promise.all([
    refreshMemberships(getToken),
    meContext(getToken)
      .then((ctx) => loadCreatorRegistration(ctx))
      .catch((err) => {
        console.error("[creator] could not load the Creator registration", err)
        return undefined
      }),
    meContext(getToken).then((ctx) => probeAdmin(ctx)),
  ])
  const marca = useMarcaStore.getState()
  const brandUser = toBrandUser(account, marca.marcaId)
  const side =
    registration === undefined || marca.status !== "ready"
      ? "brand"
      : isRegisterPath(window.location.pathname)
        ? "creator"
        : accountSide({ registration, brands: marca.brands.length, invitations: marca.invitations.length })
  if (side === "creator") return { user: toCreatorUser(brandUser), creatorRegistration: registration, adminAccess }
  const active = marca.brands.find((brand) => brand.id.toLowerCase() === marca.marcaId) ?? null
  return { user: active ? withBrand(brandUser, active) : brandUser, creatorRegistration: registration, adminAccess }
}

// Mirrors the Clerk session into the auth store, so the layouts accept the
// real account, and hands its token to useApi.
export function ClerkBridge({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, getToken } = useAuth()
  const { user } = useUser()
  const { signOut } = useClerk()
  const wasSignedIn = useRef<boolean | undefined>(undefined)
  // Drops an account load that a newer login or the logout overtook.
  const loadRun = useRef(0)

  useEffect(() => {
    if (!isLoaded) return
    const was = wasSignedIn.current
    wasSignedIn.current = isSignedIn
    const current = useAuthStore.getState().user
    if (isSignedIn && user && (was !== true || !current)) {
      const name = user.fullName || user.username || user.primaryEmailAddress?.emailAddress || "Conta"
      const account = { id: user.id, name, email: user.primaryEmailAddress?.emailAddress ?? "", photo: user.imageUrl }
      const run = ++loadRun.current
      void openAccount(account, () => getToken({ template: GATEWAY_TOKEN_TEMPLATE })).then((next) => {
        if (run === loadRun.current) useAuthStore.setState(next)
      })
    } else if (!isSignedIn) {
      loadRun.current++
      if (isRealUser(current)) useAuthStore.getState().logout()
    }
    if (!isSignedIn) useMarcaStore.getState().reset()
  }, [isLoaded, isSignedIn, user, getToken])

  // The panel shows the active Marca; screens read it as the organization.
  const activeBrand = useActiveBrand()
  useEffect(() => {
    const current = useAuthStore.getState().user
    if (current?.role === "brand" && isRealUser(current)) useAuthStore.setState({ user: withBrand(current, activeBrand) })
  }, [activeBrand])

  // The app's logout clears the store; end the Clerk session with it.
  useEffect(
    () =>
      useAuthStore.subscribe((state, previous) => {
        if (isRealUser(previous.user) && !state.user) void signOut()
      }),
    [signOut]
  )

  const auth = useMemo<ApiAuth>(
    () => ({
      signedIn: Boolean(isSignedIn),
      getToken: () => (isSignedIn ? getToken({ template: GATEWAY_TOKEN_TEMPLATE }) : Promise.resolve(null)),
    }),
    [isSignedIn, getToken]
  )

  return <ApiAuthProvider value={auth}>{children}</ApiAuthProvider>
}
