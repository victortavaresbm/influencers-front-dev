"use client"
import Link from "next/link"
import { AlertTriangle } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { optInNotice } from "@/lib/api/creator-notices"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { useAuthStore } from "@/lib/stores/auth"

// The profile connects the Social account again.
const RECONNECT_PATH = "/creator/profile"

// Shown while the last Social account is down: the deadline to reconnect,
// then the blocked state. The Creator keeps the app either way.
export function OptInBanner() {
  const { t, locale } = useI18n()
  const optIn = useAuthStore((s) => s.creatorRegistration?.optIn)
  const notice = optInNotice(optIn)
  if (!notice) return null

  const blocked = notice.kind === "blocked"
  const message = blocked
    ? t("creatorNotice.blocked")
    : notice.lapsesAt
      ? t("creatorNotice.reconnect", { date: new Date(notice.lapsesAt).toLocaleDateString(locale, { day: "2-digit", month: "long" }) })
      : t("creatorNotice.reconnectSoon")

  return (
    <div
      role={blocked ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-center gap-3 border-b px-6 py-3 text-sm",
        blocked ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"
      )}
    >
      <AlertTriangle className="size-4 shrink-0" />
      <p className="min-w-0 flex-1">{message}</p>
      <Link href={RECONNECT_PATH} className={buttonVariants({ size: "sm", variant: blocked ? "default" : "outline" })}>
        {t("creatorNotice.reconnectAction")}
      </Link>
    </div>
  )
}
