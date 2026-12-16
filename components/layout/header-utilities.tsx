"use client"

import { NoticesButton } from "@/components/layout/notices-button"
import { NotificationsButton } from "@/components/layout/notifications-button"
import { SuggestionsButton } from "@/components/layout/suggestions-button"
import { useApi } from "@/lib/api/use-api"
import { useAuthStore } from "@/lib/stores/auth"

export function HeaderUtilities() {
  const { signedIn } = useApi()
  const role = useAuthStore((state) => state.user?.role)
  return (
    <div className="flex items-center gap-1">
      <SuggestionsButton />
      {/* The notices live in notifications: demo logins keep the local ones. */}
      {signedIn && role ? <NoticesButton side={role === "brand" ? "brand" : "creator"} /> : <NotificationsButton />}
    </div>
  )
}
