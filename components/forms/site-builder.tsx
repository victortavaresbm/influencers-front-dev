"use client"

import { useMemo, useRef, useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  ClipboardList,
  Copy,
  Eye,
  Flag,
  GripVertical,
  Home,
  Monitor,
  PanelsTopLeft,
  Plus,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react"
import { TYPE_ICON, TYPE_KEY } from "@/components/forms/form-builder"
import { QuestionInspector } from "@/components/forms/question-inspector"
import { SiteAiPanel } from "@/components/forms/site-ai-panel"
import { BLOCK_ICON, BLOCK_KEY, SiteCanvas } from "@/components/forms/site-canvas"
import { SiteDesignPanel } from "@/components/forms/site-design"
import { SiteComponentsButton } from "@/components/forms/site-components"
import { SiteTemplatesButton } from "@/components/forms/site-templates"
import { SiteInspector } from "@/components/forms/site-inspector"
import { MediaUploadProvider, type MediaUploader } from "@/components/forms/media-field"
import { SitePlayer } from "@/components/forms/site-player"
import { ActionsMenu } from "@/components/ui/actions-menu"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { createQuestion, type ApplicationForm, type FormQuestion, type QuestionType } from "@/lib/mock-data/forms"
import {
  BLOCK_GROUPS,
  FIELD_PALETTE,
  QUIZ_PALETTE,
  cloneBlock,
  createBlock,
  createPage,
  defaultSite,
  duplicatePage,
  fieldBlock,
  insertBlock,
  mapBlock,
  moveBlock,
  removeBlock,
  reorderBlock,
  removePage,
  type BlockType,
  type FormSite,
  type PageKind,
  type SiteBlock,
} from "@/lib/mock-data/form-site"
import { DEFAULT_FORM_COLOR } from "@/lib/mock-data/form-site"
import { useFormStore } from "@/lib/stores/forms"
import { useApi } from "@/lib/api/use-api"
import { uploadFormMedia } from "@/lib/forms/media-upload"
import { useI18n, type MessageKey } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const GROUP_KEY: Record<(typeof BLOCK_GROUPS)[number]["id"], MessageKey> = {
  structure: "forms.group.structure",
  content: "forms.group.content",
  media: "forms.group.media",
}

type BuilderView = "visual" | "preview"
type Device = "desktop" | "mobile"

function blockPreview(block: SiteBlock) {
  switch (block.type) {
    case "banner":
    case "features":
    case "bento":
    case "steps":
    case "faq":
      return block.title
    case "heading":
    case "text":
    case "announcement":
      return block.text
    case "audio":
      return block.title || block.url
    case "button":
      return block.label
    case "testimonial":
      return block.quote
    case "image":
      return block.alt || block.caption
    case "video":
      return block.url
    case "stats":
    case "marquee":
      return block.items.map((item) => item.title).filter(Boolean).join(" · ")
    case "field":
    case "gallery":
    case "divider":
    case "spacer":
      return ""
  }
}

export function SiteBuilder({
  form,
  onChange,
  pageId: controlledPageId,
  onPageChange,
  focusQuestionId,
}: {
  form: ApplicationForm
  onChange: (next: ApplicationForm) => void
  // Optional controlled page selection (shared with the Fluxo tab).
  pageId?: string
  onPageChange?: (id: string) => void
  // A question the server refused: its field block gets selected.
  focusQuestionId?: string
}) {
  const { t } = useI18n()
  const { signedIn, request } = useApi()
  // With a real account the form lives in identity, so its media go to R2.
  const uploadMedia = useMemo<MediaUploader | null>(
    () => (signedIn ? (file, accept) => uploadFormMedia(request, form.id, file, accept) : null),
    [signedIn, request, form.id],
  )
  const primary = DEFAULT_FORM_COLOR
  const site = form.site ?? defaultSite(primary)
  const allForms = useFormStore((state) => state.forms)
  const formOptions = useMemo(
    () =>
      allForms
        .filter((item) => item.organizationId === form.organizationId && item.status !== "arquivado")
        .map((item) => ({ id: item.id, title: item.title })),
    [allForms, form.organizationId],
  )
  const [internalPageId, setInternalPageId] = useState(site.entryPageId)
  const pageId = controlledPageId ?? internalPageId
  const setPageId = (id: string) => {
    setInternalPageId(id)
    onPageChange?.(id)
  }
  const [blockId, setBlockId] = useState<string | null>(null)
  const [focused, setFocused] = useState<string | undefined>(undefined)
  if (focusQuestionId !== focused) {
    setFocused(focusQuestionId)
    const field = site.pages.flatMap((item) => item.blocks).find((block) => block.type === "field" && block.questionId === focusQuestionId)
    if (field) setBlockId(field.id)
  }
  const [view, setView] = useState<BuilderView>("visual")
  const [device, setDevice] = useState<Device>("desktop")
  const [chat, setChat] = useState(false)
  const [appearanceHeight, setAppearanceHeight] = useState<number | null>(null)
  const asideRef = useRef<HTMLElement>(null)
  const dragId = useRef<string | null>(null)

  const resizeAppearance = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const panel = event.currentTarget.parentElement
    const startHeight = appearanceHeight ?? panel?.getBoundingClientRect().height ?? 260
    const startY = event.clientY
    const max = Math.max(180, (asideRef.current?.clientHeight ?? 480) - 96)
    const previousCursor = document.body.style.cursor
    const previousSelect = document.body.style.userSelect
    document.body.style.cursor = "row-resize"
    document.body.style.userSelect = "none"
    const move = (ev: PointerEvent) => {
      const next = startHeight + (startY - ev.clientY)
      setAppearanceHeight(Math.round(Math.min(max, Math.max(180, next))))
    }
    const stop = () => {
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousSelect
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", stop)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", stop)
  }

  const page = site.pages.find((item) => item.id === pageId) ?? site.pages[0]
  const selected = page?.blocks.find((block) => block.id === blockId)

  const patchSite = (next: FormSite) => {
    const pages = next.pages
    if (!pages.some((item) => item.id === pageId) && pages[0]) setPageId(pages[0].id)
    onChange({ ...form, site: next })
  }

  const addPage = (kind: PageKind) => {
    const created = createPage(
      kind,
      kind === "landing"
        ? t("forms.pageLanding")
        : kind === "form"
          ? t("forms.pageForm")
          : kind === "thanks"
            ? t("forms.pageThanks")
            : t("forms.pageCustom"),
    )
    patchSite({
      ...site,
      pages: [...site.pages, created],
      entryPageId: kind === "landing" && !site.pages.some((item) => item.kind === "landing") ? created.id : site.entryPageId,
      fallbackPageId: kind === "thanks" && !site.pages.some((item) => item.kind === "thanks") ? created.id : site.fallbackPageId,
    })
    setPageId(created.id)
    setBlockId(null)
    setView("visual")
  }

  const addBlock = (type: Exclude<BlockType, "field">) => {
    if (!page) return
    const block = createBlock(type)
    patchSite(insertBlock(site, page.id, block, blockId ?? undefined))
    setBlockId(block.id)
    setView("visual")
  }

  // Dropping a Form/Quiz item creates the backing question (source of truth) and
  // a field block that points to it.
  const addField = (type: QuestionType) => {
    if (!page) return
    const question = createQuestion(type)
    const block = fieldBlock(question.id)
    onChange({
      ...form,
      questions: [...form.questions, question],
      site: insertBlock(site, page.id, block, blockId ?? undefined),
    })
    setBlockId(block.id)
    setView("visual")
  }

  const updateQuestion = (id: string, patch: Partial<FormQuestion>) => {
    onChange({
      ...form,
      questions: form.questions.map((question) => (question.id === id ? { ...question, ...patch } : question)),
    })
  }

  // Removing a field block also drops its question (D2: no orphan questions).
  const removeField = (block: Extract<SiteBlock, { type: "field" }>, onPage: string) => {
    onChange({
      ...form,
      questions: form.questions.filter((question) => question.id !== block.questionId),
      site: removeBlock(site, onPage, block.id),
    })
    setBlockId(null)
  }

  const toggleFinal = (id: string) => {
    patchSite({
      ...site,
      pages: site.pages.map((item) => (item.id === id ? { ...item, final: !item.final } : item)),
    })
  }

  // Create a blank page and return its id (used by "create page and link").
  const createLinkedPage = () => {
    const created = createPage("custom", t("forms.pageCustom"))
    patchSite({ ...site, pages: [...site.pages, created] })
    return created.id
  }

  const applyTemplate = (next: FormSite, questions?: FormQuestion[]) => {
    onChange({ ...form, site: next, ...(questions ? { questions } : {}) })
    setPageId(next.entryPageId)
    setBlockId(null)
    setView("visual")
  }

  const insertComponent = (blocks: SiteBlock[]) => {
    if (!page || blocks.length === 0) return
    let next = site
    let afterId = blockId ?? undefined
    for (const block of blocks) {
      next = insertBlock(next, page.id, block, afterId)
      afterId = block.id
    }
    patchSite(next)
    setBlockId(blocks[blocks.length - 1].id)
    setView("visual")
  }

  const fieldGroup = (titleKey: MessageKey, types: QuestionType[]) => (
    <div className="space-y-2">
      <p className="px-1 text-[11px] font-medium tracking-wide text-zinc-400 uppercase">{t(titleKey)}</p>
      <div className="grid grid-cols-2 gap-1.5">
        {types.map((type) => {
          const Icon = TYPE_ICON[type]
          return (
            <Button
              key={type}
              type="button"
              variant="outline"
              className="h-auto flex-col items-center gap-1 px-2 py-2 text-[11px] font-normal"
              onClick={() => addField(type)}
            >
              <Icon className="size-4" />
              {t(TYPE_KEY[type])}
            </Button>
          )
        })}
      </div>
    </div>
  )

  const palette = (
    <>
      {fieldGroup("forms.group.formFields", FIELD_PALETTE.map((item) => item.type))}
      {fieldGroup("forms.group.quiz", QUIZ_PALETTE)}
      {BLOCK_GROUPS.map((group) => (
        <div key={group.id} className="space-y-2">
          <p className="px-1 text-[11px] font-medium tracking-wide text-zinc-400 uppercase">{t(GROUP_KEY[group.id])}</p>
          <div className="grid grid-cols-2 gap-1.5">
            {group.types.map((type) => {
              const Icon = BLOCK_ICON[type]
              return (
                <Button
                  key={type}
                  type="button"
                  variant="outline"
                  className="h-auto flex-col items-center gap-1 px-2 py-2 text-[11px] font-normal"
                  onClick={() => addBlock(type as Exclude<BlockType, "field">)}
                >
                  <Icon className="size-4" />
                  {t(BLOCK_KEY[type])}
                </Button>
              )
            })}
          </div>
        </div>
      ))}
    </>
  )

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden border-t border-zinc-200 bg-white">
      <aside ref={asideRef} className="flex min-h-0 w-[16.8rem] shrink-0 flex-col border-r border-zinc-200">
        <div className="flex min-h-0 flex-1 flex-col">
          <p className="px-3 pt-3 text-xs font-medium text-zinc-500">{t("forms.blocks")}</p>
          <ScrollArea className="min-h-0 flex-1 overflow-hidden">
            <div className="space-y-1 p-3">
              {!page || page.blocks.length === 0 ? (
                <p className="px-1 text-xs text-zinc-400">{t("forms.blocksEmpty")}</p>
              ) : (
                page.blocks.map((block) => {
                  const question = block.type === "field" ? form.questions.find((item) => item.id === block.questionId) : undefined
                  const Icon = question ? TYPE_ICON[question.type] : BLOCK_ICON[block.type]
                  const preview = question?.title.trim() || blockPreview(block)
                  const kind = question ? t(TYPE_KEY[question.type]) : t(BLOCK_KEY[block.type])
                  return (
                    <div
                      key={block.id}
                      draggable
                      onDragStart={(event) => {
                        dragId.current = block.id
                        event.dataTransfer.effectAllowed = "move"
                        event.dataTransfer.setData("text/plain", block.id)
                      }}
                      onDragEnd={() => {
                        dragId.current = null
                      }}
                      onDragOver={(event) => {
                        event.preventDefault()
                        event.dataTransfer.dropEffect = "move"
                      }}
                      onDrop={(event) => {
                        event.preventDefault()
                        const fromId = dragId.current
                        dragId.current = null
                        if (!fromId || fromId === block.id) return
                        const from = page.blocks.findIndex((item) => item.id === fromId)
                        const to = page.blocks.findIndex((item) => item.id === block.id)
                        patchSite(reorderBlock(site, page.id, from, to))
                      }}
                      className="flex cursor-grab items-center gap-1 rounded-lg active:cursor-grabbing"
                    >
                      <span aria-hidden className="text-zinc-400">
                        <GripVertical className="size-4" />
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setBlockId(block.id)
                          setView("visual")
                          document.querySelector(`[data-block-id="${block.id}"]`)?.scrollIntoView({ block: "nearest" })
                        }}
                        className={cn(
                          "h-auto min-w-0 flex-1 justify-start px-2 py-1.5 text-left",
                          block.id === blockId && "bg-zinc-100",
                        )}
                      >
                        <Icon className="size-4 shrink-0 text-zinc-400" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-zinc-900">{preview || kind}</span>
                          {preview ? <span className="block truncate text-[11px] font-normal text-zinc-400">{kind}</span> : null}
                        </span>
                      </Button>
                    </div>
                  )
                })
              )}
            </div>
          </ScrollArea>
        </div>
        <div
          className={cn(
            "flex min-h-0 shrink flex-col border-t border-zinc-200",
            appearanceHeight ? "overflow-hidden" : "max-h-[70%] overflow-y-auto",
          )}
          style={appearanceHeight ? { height: appearanceHeight } : undefined}
        >
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label={t("forms.resizeHeight")}
            aria-valuemin={180}
            aria-valuenow={appearanceHeight ?? undefined}
            className="sticky top-0 z-10 flex h-2 shrink-0 cursor-row-resize items-center justify-center bg-white"
            onPointerDown={resizeAppearance}
          >
            <span className="h-1 w-8 rounded-full bg-zinc-300" />
          </div>
          <div className={cn("space-y-3 p-4 pt-2", appearanceHeight && "min-h-0 flex-1 overflow-y-auto")}>
            <p className="text-xs font-medium text-zinc-500">{t("forms.theme")}</p>
            <MediaUploadProvider value={uploadMedia}>
              <SiteDesignPanel theme={site.theme} onChange={(theme) => patchSite({ ...site, theme })} />
            </MediaUploadProvider>
          </div>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-zinc-50">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white px-3 py-2">
          <Tabs value={view} onValueChange={(value) => value && setView(value as BuilderView)}>
            <TabsList>
              <TabsTrigger value="visual">
                <PanelsTopLeft />
                {t("forms.viewVisual")}
              </TabsTrigger>
              <TabsTrigger value="preview">
                <Eye />
                {t("forms.viewPreview")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex items-center gap-1">
            {(view === "visual" || view === "preview") && (
              <>
                <Button
                  type="button"
                  variant={device === "desktop" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setDevice("desktop")}
                >
                  <Monitor />
                  {t("forms.previewDesktop")}
                </Button>
                <Button
                  type="button"
                  variant={device === "mobile" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setDevice("mobile")}
                >
                  <Smartphone />
                  {t("forms.previewMobile")}
                </Button>
              </>
            )}
            {/* The templates and sections come from identity: demo logins have none. */}
            {signedIn ? <SiteTemplatesButton form={{ ...form, site }} onApply={applyTemplate} /> : null}
            <Button type="button" variant={chat ? "secondary" : "outline"} size="sm" onClick={() => setChat((current) => !current)}>
              <Sparkles />
              {t("forms.ai")}
            </Button>
          </div>
        </div>

        {view === "visual" && page ? (
          <div className="flex min-h-0 flex-1 flex-col" onClick={() => setBlockId(null)}>
            <div className="flex items-end gap-1 overflow-x-auto overflow-y-hidden bg-zinc-100 bg-[linear-gradient(to_top,var(--color-zinc-200)_1px,transparent_1px)] px-2 pt-2">
              {site.pages.map((item) => {
                const active = item.id === page.id
                const mark = (
                  <>
                    {item.id === site.entryPageId ? <Home className="size-3.5 shrink-0 text-zinc-400" /> : null}
                    {item.kind === "form" ? <ClipboardList className="size-3.5 shrink-0 text-zinc-400" /> : null}
                    {item.final ? <Flag className="size-3.5 shrink-0 text-zinc-400" /> : null}
                  </>
                )
                if (active) {
                  return (
                    <div key={item.id} className="flex shrink-0 items-end">
                      <div className="relative z-10 flex h-9 max-w-56 min-w-28 items-center gap-1.5 rounded-t-lg border border-b-white border-zinc-200 bg-white px-3">
                        {mark}
                        <Input
                          value={item.name}
                          aria-label={t("forms.pageName")}
                          onChange={(event) =>
                            patchSite({
                              ...site,
                              pages: site.pages.map((pageItem) =>
                                pageItem.id === item.id ? { ...pageItem, name: event.target.value } : pageItem,
                              ),
                            })
                          }
                          className="h-7 border-0 bg-transparent px-0 shadow-none focus-visible:border-transparent focus-visible:ring-0"
                        />
                      </div>
                      <div className="mb-1 ml-1">
                        <ActionsMenu
                          trigger="ellipsis"
                          items={[
                            { label: t("forms.setEntry"), icon: Home, onSelect: () => patchSite({ ...site, entryPageId: page.id }) },
                            { label: t("forms.setFallback"), icon: Star, onSelect: () => patchSite({ ...site, fallbackPageId: page.id }) },
                            {
                              label: page.final ? t("forms.unsetFinal") : t("forms.setFinal"),
                              icon: Flag,
                              onSelect: () => toggleFinal(page.id),
                            },
                            {
                              label: t("forms.duplicatePage"),
                              icon: Copy,
                              onSelect: () => {
                                const next = duplicatePage(site, page.id)
                                const added = next.pages[next.pages.length - 1]
                                patchSite(next)
                                if (added) setPageId(added.id)
                              },
                            },
                            {
                              label: t("forms.deletePage"),
                              icon: Trash2,
                              destructive: true,
                              disabled: site.pages.length <= 1,
                              onSelect: () => patchSite(removePage(site, page.id)),
                            },
                          ]}
                        />
                      </div>
                    </div>
                  )
                }
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPageId(item.id)
                      setBlockId(null)
                    }}
                    className="flex h-8 max-w-48 shrink-0 items-center gap-1.5 rounded-t-lg px-3 text-sm text-zinc-500 hover:bg-white/70"
                  >
                    {mark}
                    <span className="truncate">{item.name}</span>
                  </button>
                )
              })}
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button type="button" variant="ghost" size="icon-sm" aria-label={t("forms.addPage")} className="mb-1" />}
                >
                  <Plus />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onClick={() => addPage("landing")}>{t("forms.pageLanding")}</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => addPage("form")}>{t("forms.pageForm")}</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => addPage("thanks")}>{t("forms.pageThanks")}</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => addPage("custom")}>{t("forms.pageCustom")}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <ScrollArea className="min-h-0 flex-1 overflow-hidden">
              <div className="min-h-full">
                <div className={cn("mx-auto min-h-full p-6", device === "mobile" ? "max-w-[392px]" : "max-w-4xl")}>
                  <div className={cn("min-h-full", device === "mobile" && "overflow-hidden rounded-[28px] border border-zinc-200 shadow-sm")}>
                    <SiteCanvas
                      form={form}
                      site={site}
                      page={page}
                      mode="edit"
                      formOptions={formOptions}
                      selectedBlockId={blockId ?? undefined}
                      onSelectBlock={setBlockId}
                      onReorder={(fromId, toId, place) => {
                        const from = page.blocks.findIndex((item) => item.id === fromId)
                        let to = page.blocks.findIndex((item) => item.id === toId)
                        if (from < 0 || to < 0 || from === to) return
                        if (place === "after") to += 1
                        if (from < to) to -= 1
                        patchSite(reorderBlock(site, page.id, from, to))
                      }}
                    />
                  </div>
                </div>
              </div>
            </ScrollArea>
          </div>
        ) : null}

        {view === "preview" ? (
          <ScrollArea className="min-h-0 flex-1 overflow-hidden">
            <div className={cn(device === "desktop" && "mx-auto max-w-4xl p-4")}>
              <SitePlayer form={{ ...form, site }} preview device={device} />
            </div>
          </ScrollArea>
        ) : null}
      </div>

      <aside className="flex min-h-0 w-72 shrink-0 flex-col border-l border-zinc-200 bg-white">
        {chat ? (
          <SiteAiPanel
            form={{ ...form, site }}
            site={site}
            onApply={(next) => {
              patchSite(next)
              setPageId(next.entryPageId)
              setBlockId(null)
            }}
          />
        ) : selected && page && selected.type === "field" ? (
          <ScrollArea className="min-h-0 flex-1 overflow-hidden">
            <div className="p-4">
              {(() => {
                const fieldBlockSel = selected
                const question = form.questions.find((item) => item.id === fieldBlockSel.questionId)
                const questionIndex = form.questions.findIndex((item) => item.id === fieldBlockSel.questionId)
                if (!question) {
                  return <p className="text-sm text-zinc-500">{t("forms.fieldQuestionHint")}</p>
                }
                return (
                  <QuestionInspector
                    question={question}
                    index={questionIndex}
                    onChange={(patch) => updateQuestion(question.id, patch)}
                    onDelete={() => removeField(fieldBlockSel, page.id)}
                  />
                )
              })()}
            </div>
          </ScrollArea>
        ) : selected && page ? (
          <ScrollArea className="min-h-0 flex-1 overflow-hidden">
            <div className="p-4">
              <MediaUploadProvider value={uploadMedia}>
                <SiteInspector
                  site={site}
                  block={selected}
                  formOptions={formOptions}
                  onCreatePage={createLinkedPage}
                  onChange={(block) => patchSite(mapBlock(site, page.id, block.id, () => block))}
                  onDelete={() => {
                    patchSite(removeBlock(site, page.id, selected.id))
                    setBlockId(null)
                  }}
                />
              </MediaUploadProvider>
              <div className="mt-4">
                <ActionsMenu
                  align="start"
                  items={[
                    {
                      label: t("forms.moveUp"),
                      icon: ArrowUp,
                      onSelect: () => patchSite(moveBlock(site, page.id, selected.id, -1)),
                    },
                    {
                      label: t("forms.moveDown"),
                      icon: ArrowDown,
                      onSelect: () => patchSite(moveBlock(site, page.id, selected.id, 1)),
                    },
                    {
                      label: t("forms.duplicateBlock"),
                      icon: Copy,
                      onSelect: () => {
                        const copy = cloneBlock(selected)
                        patchSite(insertBlock(site, page.id, copy, selected.id))
                        setBlockId(copy.id)
                      },
                    },
                  ]}
                />
              </div>
            </div>
          </ScrollArea>
        ) : (
          <ScrollArea className="min-h-0 flex-1 overflow-hidden">
            <div className="space-y-4 p-3">
              {signedIn ? <SiteComponentsButton form={{ ...form, site }} site={site} onInsert={insertComponent} /> : null}
              <p className="px-1 text-xs font-medium text-zinc-500">{t("forms.elements")}</p>
              {palette}
            </div>
          </ScrollArea>
        )}
      </aside>
    </div>
  )
}
