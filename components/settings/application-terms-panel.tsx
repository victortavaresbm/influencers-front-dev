"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { MarkdownEditor } from "@/components/ui/markdown-editor"
import { toast } from "@/components/ui/toast"
import { applicationTermsMarkdown } from "@/lib/application-terms"
import { useI18n } from "@/lib/i18n"
import { useApplicationTermsStore } from "@/lib/stores/application-terms"
import { useAuthStore } from "@/lib/stores/auth"

export function ApplicationTermsPanel() {
  const { t } = useI18n()
  const organizationId = useAuthStore((state) => state.user?.organizationId)
  const saved = useApplicationTermsStore((state) =>
    organizationId ? applicationTermsMarkdown(state.markdownByOrg, organizationId) : "",
  )
  const setMarkdown = useApplicationTermsStore((state) => state.setMarkdown)
  const [draft, setDraft] = useState<string | null>(null)
  const value = draft ?? saved
  const dirty = draft !== null && draft !== saved

  if (!organizationId) return null

  return (
    <Card className="p-5">
      <h2 className="text-sm font-semibold text-foreground">{t("settings.terms")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("settings.termsHelp")}</p>
      <div className="mt-4">
        <MarkdownEditor value={value} onChange={setDraft} placeholder={t("settings.termsPlaceholder")} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{t("settings.termsEmptyHint")}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={!dirty} onClick={() => setDraft(null)}>
          {t("settings.levelsCancel")}
        </Button>
        <Button
          type="button"
          disabled={!dirty}
          onClick={() => {
            setMarkdown(organizationId, value)
            setDraft(null)
            toast.add({ type: "success", title: t("settings.termsSaved") })
          }}
        >
          {t("settings.levelsSave")}
        </Button>
      </div>
    </Card>
  )
}
