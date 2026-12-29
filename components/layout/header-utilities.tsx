"use client"

import { NoticesButton } from "@/components/layout/notices-button"
import { NotificationsButton } from "@/components/layout/notifications-button"
import { SuggestionsButton } from "@/components/layout/suggestions-button"
import { useActiveBrand } from "@/lib/api/marca"
import { useApi } from "@/lib/api/use-api"
import { useAuthStore } from "@/lib/stores/auth"

export function HeaderUtilities() {
  const { signedIn } = useApi()
  const role = useAuthStore((state) => state.user?.role)
  // A suspended Marca is refused its notices: no bell to fail on.
  const suspended = useActiveBrand()?.suspended && role === "brand"
  return (
    <div className="flex items-center gap-1">
      <SuggestionsButton />
      {/* The notices live in notifications: demo logins keep the local ones. */}
      {suspended ? null : signedIn && role ? <NoticesButton side={role === "brand" ? "brand" : "creator"} /> : <NotificationsButton />}
    </div>
  )
}
