"use client"

import { use, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Archive, Copy, ExternalLink, GitBranch, Link2, PanelsTopLeft, Pause, Play, Users } from "lucide-react"
import { TopBar } from "@/components/layout/top-bar"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/components/ui/toast"
import { FunnelFlow } from "@/components/forms/funnel-flow"
import { SiteBuilder } from "@/components/forms/site-builder"
import { LeadsPanel } from "@/components/forms/leads/leads-panel"
import { canPublish, type ApplicationForm, type FormStatus } from "@/lib/mock-data/forms"
import { formPublicPath } from "@/lib/forms/brief-check"
import { DEFAULT_FORM_COLOR, defaultSite } from "@/lib/mock-data/form-site"
import { useAuthStore } from "@/lib/stores/auth"
import { useFormStore } from "@/lib/stores/forms"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { archiveRemote, duplicateRemote } from "@/components/forms/remote-actions"
import { getApplicationForm } from "@/lib/api/application-forms"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { formErrorText, formWarningText, fromView, publishForm, saveForm, type SaveFormResult } from "@/lib/forms/form-api"

const STATUS_META: Record<FormStatus, { key: MessageKey; dot: string }> = {
  publicado: { key: "forms.statusActive", dot: "#16a34a" },
  inativo: { key: "forms.statusInactive", dot: "#d97706" },
  rascunho: { key: "forms.statusDraft", dot: "#a1a1aa" },
  arquivado: { key: "forms.statusArchived", dot: "#71717a" },
}

export default function FunnelEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { t } = useI18n()
  const router = useRouter()
  const api = useApi()
  const user = useAuthStore((state) => state.user)
  const organizationId = user?.organizationId
  const putForm = useFormStore((state) => state.putForm)
  const forms = useFormStore((state) => state.forms)
  const responses = useFormStore((state) => state.responses)
  const updateForm = useFormStore((state) => state.updateForm)
  const duplicateForm = useFormStore((state) => state.duplicateForm)
  const archiveForm = useFormStore((state) => state.archiveForm)
  const stored = forms.find((form) => form.id === id && form.organizationId === organizationId)
  const [draft, setDraft] = useState<ApplicationForm | null>(null)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  const [tab, setTab] = useState("builder")
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null)
  // A real account opens the form from identity before editing it.
  const [opened, setOpened] = useState<{ id: string; error: string | null } | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ tone: "error" | "warning"; text: string; questionId?: string } | null>(null)
  // The public link of the version just published, for the Member to copy.
  const [publishedLink, setPublishedLink] = useState<string | null>(null)

  useEffect(() => {
    if (!api.signedIn || !user) return
    let cancelled = false
    getApplicationForm(api.request, id)
      .then((view) => {
        if (cancelled) return
        putForm(fromView(view, user))
        setLoadedId(null)
        setOpened({ id, error: null })
      })
      .catch((err) => {
        if (cancelled) return
        const notFound = apiErrorCode(err) === "application_form_not_found"
        setOpened({ id, error: notFound ? null : apiErrorMessage(t, err) })
      })
    return () => {
      cancelled = true
    }
    // Opens once per form and account: reloading the page reads it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.signedIn, id, user?.organizationId])

  if (api.signedIn && opened?.id !== id) return null

  if (stored && loadedId !== stored.id) {
    setLoadedId(stored.id)
    setDraft(structuredClone(stored))
  }

  if (!stored || opened?.error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3">
        <p className="text-sm text-zinc-500">{opened?.error ?? t("pages.formNotFound")}</p>
        <Button variant="outline" size="sm" render={<Link href="/forms" />}>
          <ArrowLeft />
          {t("pages.back")}
        </Button>
      </div>
    )
  }

  if (!draft || draft.id !== stored.id) return null

  if (!draft.site) {
    setDraft({
      ...draft,
      site: defaultSite(
        DEFAULT_FORM_COLOR,
        draft.questions.map((question) => question.id),
      ),
    })
    return null
  }

  const formResponses = responses.filter((response) => response.formId === stored.id)

  const save = (status: FormStatus) => {
    if (api.signedIn) {
      void saveRemote()
      return
    }
    if (status === "publicado" && !canPublish(draft)) return
    updateForm(draft.id, { ...draft, status })
    setDraft({ ...draft, status })
  }

  // The local edits stay on screen whatever identity answers.
  const saveRemote = async () => {
    if (saving) return
    setSaving(true)
    try {
      const result = await saveForm(api.request, draft)
      if (result.status === "saved") {
        putForm({ ...draft, version: result.form.version, updatedAt: result.form.updatedAt })
        setDraft((current) => current && { ...current, version: result.form.version })
        const warning = result.warnings[0]
        setNotice(warning ? { tone: "warning", text: formWarningText(warning) } : null)
        toast.add({ type: "success", title: "Rascunho salvo" })
      } else {
        showRefusal(result)
      }
    } catch (err) {
      setNotice({ tone: "error", text: formErrorText(apiErrorCode(err)) ?? apiErrorMessage(t, err) })
    } finally {
      setSaving(false)
    }
  }

  // The builder opens the page or question identity refused.
  const showRefusal = (result: Exclude<SaveFormResult, { status: "saved" }>) => {
    if (result.status === "conflict") {
      setNotice({ tone: "error", text: formErrorText("application_form_version_conflict") ?? "" })
      return
    }
    setNotice({ tone: "error", text: formErrorText(result.code) ?? t("api.error.generic", { code: result.code }), questionId: result.questionId })
    if (result.pageId) {
      setSelectedPageId(result.pageId)
      setTab("builder")
    }
  }

  const publishRemote = async () => {
    if (saving) return
    setSaving(true)
    setPublishedLink(null)
    try {
      const result = await publishForm(api.request, draft)
      if (result.status !== "published") {
        if (result.version) {
          putForm({ ...draft, version: result.version })
          setDraft((current) => current && { ...current, version: result.version })
        }
        showRefusal(result)
        return
      }
      const published = { ...draft, status: result.form.status, version: result.form.version, updatedAt: result.form.updatedAt }
      putForm(published)
      setDraft(published)
      const warning = result.warnings[0]
      setNotice(warning ? { tone: "warning", text: formWarningText(warning) } : null)
      setPublishedLink(`${window.location.origin}${result.link}`)
    } catch (err) {
      setNotice({ tone: "error", text: formErrorText(apiErrorCode(err)) ?? apiErrorMessage(t, err) })
    } finally {
      setSaving(false)
    }
  }

  const statusMeta = STATUS_META[draft.status]

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TopBar
        title={draft.title || t("forms.untitled")}
        subtitle={t("forms.responsesCount", { count: formResponses.length })}
        leading={
          <Button variant="outline" size="sm" render={<Link href="/forms" />}>
            <ArrowLeft />
            {t("pages.back")}
          </Button>
        }
        actions={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700">
              <span className="size-2 rounded-full" style={{ background: statusMeta.dot }} />
              {t(statusMeta.key)}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(`${window.location.origin}${formPublicPath(draft.id)}`)
                toast.add({ type: "success", title: t("forms.linkCopied") })
              }}
            >
              <Link2 />
              {t("forms.copyLink")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.open(formPublicPath(draft.id), "_blank", "noopener,noreferrer")}
            >
              <ExternalLink />
              {t("forms.openLp")}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => save("rascunho")}>
              {t("forms.saveDraft")}
            </Button>
            {/* identity has no pause: a published form stays live until archived. */}
            {api.signedIn ? (
              <Button type="button" size="sm" disabled={saving} onClick={() => void publishRemote()}>
                <Play />
                {t("forms.publish")}
              </Button>
            ) : draft.status === "publicado" ? (
              <Button type="button" variant="outline" size="sm" onClick={() => save("inativo")}>
                <Pause />
                {t("forms.setInactive")}
              </Button>
            ) : (
              <Button type="button" size="sm" disabled={!canPublish(draft)} onClick={() => save("publicado")}>
                <Play />
                {t("forms.publish")}
              </Button>
            )}
          </>
        }
      />

      <div className="flex min-h-0 flex-1 flex-col px-6 pt-4">
        <Tabs value={tab} onValueChange={(value) => value && setTab(value)} className="min-h-0 flex-1">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <TabsList>
              <TabsTrigger value="builder">
                <PanelsTopLeft />
                {t("forms.tabBuilder")}
              </TabsTrigger>
              <TabsTrigger value="flow">
                <GitBranch />
                {t("forms.tabFlow")}
              </TabsTrigger>
              <TabsTrigger value="leads">
                <Users />
                {t("forms.tabLeads")}
              </TabsTrigger>
            </TabsList>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  const copyId = api.signedIn
                    ? await duplicateRemote(api.request, draft, putForm, t)
                    : duplicateForm(draft.id, t("forms.copyName", { title: draft.title }))?.id
                  if (copyId) router.push(`/forms/${copyId}`)
                }}
              >
                <Copy />
                {t("forms.duplicate")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={async () => {
                  if (api.signedIn && !(await archiveRemote(api.request, draft, putForm, t))) return
                  if (!api.signedIn) archiveForm(draft.id)
                  router.push("/forms")
                }}
              >
                <Archive />
                {t("forms.archive")}
              </Button>
            </div>
          </div>

          {notice ? (
            <p role="alert" className={cn("mb-3 rounded-lg px-3 py-2 text-sm", notice.tone === "error" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800")}>
              {notice.text}
            </p>
          ) : null}

          {publishedLink ? (
            <div role="status" className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
              <span>Formulário publicado. Divulgue o link:</span>
              <code className="min-w-0 truncate rounded bg-white px-1.5 py-0.5 text-xs">{publishedLink}</code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(publishedLink)
                  toast.add({ type: "success", title: t("forms.linkCopied") })
                }}
              >
                <Link2 />
                {t("forms.copyLink")}
              </Button>
            </div>
          ) : null}

          <TabsContent value="builder" className="-mx-6 flex min-h-0 flex-col overflow-hidden">
            <SiteBuilder
              form={draft}
              onChange={setDraft}
              pageId={selectedPageId ?? undefined}
              onPageChange={setSelectedPageId}
              focusQuestionId={notice?.questionId}
            />
          </TabsContent>

          <TabsContent value="flow" className="-mx-6 min-h-0 flex-1 overflow-hidden border-t border-zinc-200">
            <FunnelFlow
              site={draft.site}
              selectedPageId={selectedPageId ?? draft.site.entryPageId}
              onSelectPage={(id) => {
                setSelectedPageId(id)
                setTab("builder")
              }}
              onChange={(site) => setDraft({ ...draft, site })}
            />
          </TabsContent>

          <TabsContent value="leads" className="min-h-0 overflow-auto pb-6">
            <LeadsPanel form={draft} responses={formResponses} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}

