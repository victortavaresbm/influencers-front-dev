"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Megaphone, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardAction, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { useI18n } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"
import { usePlatformNoticeStore, type PlatformNotice } from "@/lib/stores/platform-notice"

function isExternal(href: string) {
  return /^https?:\/\//i.test(href)
}

export function PlatformBanner() {
  const { t } = useI18n()
  const user = useAuthStore((state) => state.user)
  const custom = usePlatformNoticeStore((state) => state.custom)
  const dismissedByUser = usePlatformNoticeStore((state) => state.dismissedByUser)
  const publish = usePlatformNoticeStore((state) => state.publish)
  const dismiss = usePlatformNoticeStore((state) => state.dismiss)
  const [ready, setReady] = useState(() => usePlatformNoticeStore.persist.hasHydrated())
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Omit<PlatformNotice, "revision">>({
    title: "",
    body: "",
    href: "",
    linkLabel: "",
  })

  useEffect(() => {
    const unsub = usePlatformNoticeStore.persist.onFinishHydration(() => setReady(true))
    if (!usePlatformNoticeStore.persist.hasHydrated()) void usePlatformNoticeStore.persist.rehydrate()
    return unsub
  }, [])

  const notice: PlatformNotice = custom ?? {
    revision: 0,
    title: t("home.noticeDefaultTitle"),
    body: t("home.noticeDefaultBody"),
    href: "/reports",
    linkLabel: t("home.noticeDefaultLink"),
  }
  const hidden = Boolean(user && dismissedByUser[user.id] === notice.revision)

  function openEditor() {
    setDraft({
      title: notice.title,
      body: notice.body,
      href: notice.href,
      linkLabel: notice.linkLabel,
    })
    setEditing(true)
  }

  function save() {
    if (!draft.title.trim() || !draft.body.trim()) return
    publish(draft)
    setEditing(false)
  }

  if (!ready) return <Skeleton className="h-28 rounded-xl" />
  if (hidden) return null

  const link = notice.href && (notice.linkLabel || t("home.noticeDefaultLink"))

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Megaphone className="size-4" />
            </span>
            <CardTitle>{notice.title}</CardTitle>
            <Badge variant="secondary">{t("home.noticeBadge")}</Badge>
          </div>
          <CardAction>
            <div className="flex items-center gap-1">
              <Button type="button" variant="outline" size="sm" onClick={openEditor}>
                {t("home.noticeEdit")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("home.noticeDismiss")}
                disabled={!user}
                onClick={() => user && dismiss(user.id, notice.revision)}
              >
                <X />
              </Button>
            </div>
          </CardAction>
          <CardDescription>{notice.body}</CardDescription>
        </CardHeader>
        {link ? (
          <CardFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              render={
                isExternal(notice.href) ? (
                  <a href={notice.href} target="_blank" rel="noreferrer" />
                ) : (
                  <Link href={notice.href} />
                )
              }
            >
              {notice.linkLabel || t("home.noticeDefaultLink")}
            </Button>
          </CardFooter>
        ) : null}
      </Card>

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("home.noticeEditTitle")}</DialogTitle>
            <DialogDescription>{t("home.noticeEditHelp")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-2">
              <Label htmlFor="platform-notice-title">{t("home.noticeTitle")}</Label>
              <Input
                id="platform-notice-title"
                value={draft.title}
                onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="platform-notice-body">{t("home.noticeBody")}</Label>
              <Textarea
                id="platform-notice-body"
                value={draft.body}
                onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="platform-notice-label">{t("home.noticeLinkLabel")}</Label>
              <Input
                id="platform-notice-label"
                value={draft.linkLabel}
                onChange={(event) => setDraft((current) => ({ ...current, linkLabel: event.target.value }))}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="platform-notice-href">{t("home.noticeLink")}</Label>
              <Input
                id="platform-notice-href"
                value={draft.href}
                placeholder="/reports"
                onChange={(event) => setDraft((current) => ({ ...current, href: event.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditing(false)}>
              {t("home.noticeCancel")}
            </Button>
            <Button type="button" disabled={!draft.title.trim() || !draft.body.trim()} onClick={save}>
              {t("home.noticeSave")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
