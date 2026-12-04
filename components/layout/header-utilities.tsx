"use client"

import { NotificationsButton } from "@/components/layout/notifications-button"
import { SuggestionsButton } from "@/components/layout/suggestions-button"

export function HeaderUtilities() {
  return (
    <div className="flex items-center gap-1">
      <SuggestionsButton />
      <NotificationsButton />
    </div>
  )
}
