"use client"
import { useEffect, useMemo, useRef } from "react"
import { useAuth, useClerk, useUser } from "@clerk/nextjs"
import { ApiAuthProvider, type ApiAuth } from "@/lib/api/use-api"
import { GATEWAY_TOKEN_TEMPLATE } from "@/lib/api/clerk"
import { refreshMemberships, useActiveBrand, useMarcaStore } from "@/lib/api/marca"
import { useAuthStore } from "@/lib/stores/auth"
import { isRealUser, toBrandUser, withBrand } from "@/lib/auth/brand-user"

export { isRealUser }

// Mirrors the Clerk session into the auth store, so the layouts accept the
// real account, and hands its token to useApi.
export function ClerkBridge({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, getToken } = useAuth()
  const { user } = useUser()
  const { signOut } = useClerk()
  const wasSignedIn = useRef<boolean | undefined>(undefined)

  useEffect(() => {
    if (!isLoaded) return
    const was = wasSignedIn.current
    wasSignedIn.current = isSignedIn
    const current = useAuthStore.getState().user
    if (isSignedIn && user && (was !== true || !current)) {
      const name = user.fullName || user.username || user.primaryEmailAddress?.emailAddress || "Conta"
      const account = { id: user.id, name, email: user.primaryEmailAddress?.emailAddress ?? "", photo: user.imageUrl }
      const marca = useMarcaStore.getState()
      const active = marca.brands.find((brand) => brand.id.toLowerCase() === marca.marcaId) ?? null
      const real = toBrandUser(account, marca.marcaId)
      useAuthStore.setState({ user: active ? withBrand(real, active) : real })
      void refreshMemberships(() => getToken({ template: GATEWAY_TOKEN_TEMPLATE }))
    } else if (!isSignedIn && isRealUser(current)) {
      useAuthStore.getState().logout()
    }
    if (!isSignedIn) useMarcaStore.getState().reset()
  }, [isLoaded, isSignedIn, user, getToken])

  // The panel shows the active Marca; screens read it as the organization.
  const activeBrand = useActiveBrand()
  useEffect(() => {
    const current = useAuthStore.getState().user
    if (current && isRealUser(current)) useAuthStore.setState({ user: withBrand(current, activeBrand) })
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
