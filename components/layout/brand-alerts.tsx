"use client"

import { useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { toast } from "@/components/ui/toast"
import { listMarcaApplications } from "@/lib/api/application-forms"
import { listPendingParticipations } from "@/lib/api/participations"
import { listNotices } from "@/lib/api/platform-notices"
import { useApi } from "@/lib/api/use-api"
import { buildQueue } from "@/lib/crm/approval-queue"
import { useI18n } from "@/lib/i18n"
import { newRequests, newestAt } from "@/lib/notices/arrivals"
import { playChime, unlockChime } from "@/lib/notices/chime"
import { noticeView } from "@/lib/notices/notice-view"
import { useBrandAlerts } from "@/lib/stores/brand-alerts"

const EVERY_MS = 20_000

// Tells the Brand, on any screen, that a Creator asked to join. There is no
// push channel, so it asks the notices again every few seconds.
export function BrandAlerts() {
  const { request, marcaId, signedIn } = useApi()
  const { t } = useI18n()
  const router = useRouter()
  const arrivals = useBrandAlerts((state) => state.arrivals)
  // The poll outlives a language change.
  const show = useRef({ t, router })
  useEffect(() => {
    show.current = { t, router }
  }, [t, router])

  useEffect(() => {
    window.addEventListener("pointerdown", unlockChime)
    window.addEventListener("keydown", unlockChime)
    return () => {
      window.removeEventListener("pointerdown", unlockChime)
      window.removeEventListener("keydown", unlockChime)
    }
  }, [])

  useEffect(() => {
    if (!signedIn || !marcaId) return
    let stopped = false
    let since: string | null = null
    let timer: ReturnType<typeof setTimeout>
    useBrandAlerts.getState().reset()

    const check = async () => {
      try {
        const notices = await listNotices(request, "brand")
        if (stopped) return
        const fresh = newRequests(notices, since)
        since = newestAt(notices, since)
        if (fresh.length > 0) {
          const { muted, arrived } = useBrandAlerts.getState()
          arrived(fresh.length)
          if (!muted) playChime(fresh[0].id)
          const { t: text, router: navigate } = show.current
          const view = noticeView(fresh[0])
          toast.add({
            title: fresh.length === 1 ? text(view.textKey, view.vars) : text("notices.newRequests", { count: fresh.length }),
            actionProps: { children: text("notices.openCrm"), onClick: () => navigate.push("/crm") },
          })
        }
      } catch (error) {
        // The next round tries again; the bell shows the error when opened.
        console.error("[notices] could not check for new requests", error)
      }
      if (!stopped) timer = setTimeout(check, EVERY_MS)
    }
    void check()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [request, signedIn, marcaId])

  useEffect(() => {
    if (!signedIn || !marcaId) return
    let stopped = false
    Promise.all([listMarcaApplications(request), listPendingParticipations(request)]).then(
      ([applications, participations]) => {
        if (stopped) return
        useBrandAlerts.getState().setPending(buildQueue(applications, participations, []).filter((row) => !row.processing).length)
      },
      (error: unknown) => console.error("[notices] could not count the pending requests", error)
    )
    return () => {
      stopped = true
    }
  }, [request, signedIn, marcaId, arrivals])

  return null
}
