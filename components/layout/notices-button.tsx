"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Bell, Volume2, VolumeX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { apiErrorMessage } from "@/lib/api/errors"
import { listNotices, markNoticeRead, type Notice, type NoticeSide } from "@/lib/api/platform-notices"
import { useApi } from "@/lib/api/use-api"
import { useI18n } from "@/lib/i18n"
import { isUnread, noticeView, withRead } from "@/lib/notices/notice-view"
import { formatNotificationTime, localIso } from "@/lib/notifications"
import { useBrandAlerts } from "@/lib/stores/brand-alerts"
import { localeToLang } from "@/lib/stores/preferences"
import { cn } from "@/lib/utils"

// scope is whose notices these are: after the Marca changes, the previous
// one's never show.
interface Loaded {
  scope: string
  items: Notice[] | null
  error: unknown
}

// The real account's notices, from the notifications service.
export function NoticesButton({ side }: { side: NoticeSide }) {
  const { t, locale } = useI18n()
  const { request, marcaId } = useApi()
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  // Drops an answer that a newer load overtook.
  const run = useRef(0)

  const scope = side === "creator" ? "me" : (marcaId ?? "")
  const current = loaded?.scope === scope ? loaded : null
  const items = current?.items ?? null

  const load = useCallback(() => {
    const id = ++run.current
    listNotices(request, side).then(
      (next) => {
        if (id === run.current) setLoaded({ scope, items: next, error: null })
      },
      (error: unknown) => {
        if (id !== run.current) return
        console.error("[notices] could not load the notices", error)
        // A failed reload keeps the list already shown.
        setLoaded((previous) => ({ scope, items: previous?.scope === scope ? previous.items : null, error }))
      }
    )
  }, [request, side, scope])

  // The Creator's dot needs the list before the popover opens; the Brand has
  // no read state, so its list loads only when opened.
  useEffect(() => {
    if (side === "creator" || open) load()
  }, [side, open, load])

  const read = (notice: Notice) => {
    if (!isUnread(notice, side)) return
    markNoticeRead(request, notice.id).then(
      () => {
        // A list requested before the mark would bring the notice back unread.
        run.current++
        setLoaded((previous) =>
          previous?.items ? { ...previous, items: withRead(previous.items, notice.id, new Date().toISOString()) } : previous
        )
      },
      (error: unknown) => console.error("[notices] could not mark the notice as read", error)
    )
  }

  // The Brand's notices have no read state: its dot is what arrived since the bell was last opened.
  const { muted, setMuted, unseen, seen } = useBrandAlerts()
  const unread = side === "brand" ? unseen : (items?.filter((notice) => isUnread(notice, side)).length ?? 0)
  const label = unread
    ? `${t("notifications.label")}. ${t("notifications.unread", { count: unread })}`
    : t("notifications.label")

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next && side === "brand") seen()
      }}
    >
      <PopoverTrigger
        render={<Button type="button" variant="ghost" size="icon" className="relative text-zinc-500" aria-label={label} />}
      >
        <Bell />
        {unread > 0 && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-foreground" />}
      </PopoverTrigger>
      <PopoverContent align="end" side="bottom" sideOffset={8} className="w-96 p-0">
        <div className="flex items-center justify-between pr-2">
          <PopoverTitle className="px-3 py-2 text-sm">{t("notifications.title")}</PopoverTitle>
          {side === "brand" ? (
            <Button type="button" variant="ghost" size="sm" aria-pressed={!muted} onClick={() => setMuted(!muted)}>
              {muted ? <VolumeX /> : <Volume2 />}
              {t(muted ? "notices.soundOff" : "notices.soundOn")}
            </Button>
          ) : null}
        </div>
        <Separator />
        {items ? (
          items.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">{t("notifications.empty")}</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto overscroll-contain">
              {items.map((notice) => (
                <li key={notice.id}>
                  <NoticeRow
                    notice={notice}
                    unread={isUnread(notice, side)}
                    time={formatNotificationTime(localIso(new Date(notice.createdAt)), localeToLang(locale))}
                    onRead={() => read(notice)}
                    onLeave={() => setOpen(false)}
                  />
                </li>
              ))}
            </ul>
          )
        ) : current?.error ? (
          <div className="grid justify-items-center gap-2 px-3 py-6 text-center">
            <p className="text-sm text-muted-foreground">{t("notices.loadFailed")}</p>
            <p role="alert" className="text-xs text-red-600">{apiErrorMessage(t, current.error)}</p>
            <Button type="button" variant="outline" size="sm" onClick={load}>{t("marca.retry")}</Button>
          </div>
        ) : (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">{t("notices.loading")}</p>
        )}
      </PopoverContent>
    </Popover>
  )
}

interface NoticeRowProps {
  notice: Notice
  unread: boolean
  time: string
  onRead: () => void
  onLeave: () => void
}

function NoticeRow({ notice, unread, time, onRead, onLeave }: NoticeRowProps) {
  const { t } = useI18n()
  const view = noticeView(notice)
  const className = cn(
    "flex w-full gap-3 px-3 py-2.5 text-left outline-none hover:bg-muted focus-visible:bg-muted",
    unread && "bg-muted/40"
  )
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm text-foreground", unread && "font-medium")}>{t(view.textKey, view.vars)}</span>
        {view.detail && (
          <span className="mt-0.5 block text-xs text-muted-foreground">{t(view.detail.key, view.detail.vars)}</span>
        )}
        <span className="mt-0.5 block text-xs text-muted-foreground">{time}</span>
      </span>
      {unread && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground" />}
    </>
  )
  if (view.href) {
    return (
      <Link
        href={view.href}
        className={className}
        onClick={() => {
          onRead()
          onLeave()
        }}
      >
        {content}
      </Link>
    )
  }
  // No page to open: a Creator still marks it as read here.
  return unread ? (
    <button type="button" className={className} onClick={onRead}>{content}</button>
  ) : (
    <div className={className}>{content}</div>
  )
}
