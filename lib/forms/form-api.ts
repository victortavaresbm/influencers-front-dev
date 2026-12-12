// The builder's form (ApplicationForm + FormSite) as identity stores it, and
// the outcomes the screens show. With a real account the forms live in
// identity; demo logins keep the local store. Pure, for `node --test`.
import { ApiError, type HttpMethod } from "../api/client"
import { getCampaign } from "../api/campaigns"
import {
  archiveApplicationForm,
  createApplicationForm,
  listApplicationForms,
  updateApplicationForm,
  type ApiFormBlock,
  type ApiFormContent,
  type ApplicationFormView,
} from "../api/application-forms"
import { DEFAULT_FORM_COLOR, defaultSite, defaultTheme, type FormSite, type SiteBlock, type SiteTheme } from "../mock-data/form-site"
import type { ApplicationForm, FormQuestion, FormStatus } from "../mock-data/forms"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type FormOwner = Pick<ApplicationForm, "organizationId" | "organizationName">

const STATUS: Record<string, FormStatus> = { draft: "rascunho", published: "publicado", archived: "arquivado" }

// Blocks whose call to action may still have no destination: identity wants
// the action left out then, and the builder wants { kind: "none" }.
const ACTION_BLOCKS = new Set(["banner", "announcement", "button"])

function hasDestination(action: unknown) {
  const a = action as { kind?: string; pageId?: string; url?: string } | undefined
  return (a?.kind === "page" && !!a.pageId) || (a?.kind === "url" && !!a.url)
}

export function toContent(form: Pick<ApplicationForm, "questions" | "site">): ApiFormContent {
  const site = form.site ?? defaultSite(DEFAULT_FORM_COLOR, form.questions.map((question) => question.id))
  return {
    pages: site.pages.map(({ final, blocks, ...page }) => ({
      ...page,
      final: Boolean(final),
      blocks: blocks.map((block) => {
        const out = { ...block } as ApiFormBlock
        if (!hasDestination(out.action)) delete out.action
        return out
      }),
    })),
    questions: form.questions.map(({ match, ...question }) => ({ ...question, match: { weight: match?.weight ?? 0, ideal: match?.ideal } })),
    theme: { ...site.theme },
    flow: { entryPageId: site.entryPageId, fallbackPageId: site.fallbackPageId || undefined, rules: site.rules },
  }
}

function siteFrom(content: ApiFormContent): FormSite {
  return {
    entryPageId: content.flow.entryPageId,
    fallbackPageId: content.flow.fallbackPageId ?? "",
    rules: content.flow.rules as FormSite["rules"],
    theme: { ...defaultTheme(DEFAULT_FORM_COLOR), ...content.theme } as SiteTheme,
    pages: content.pages.map(({ final, ...page }) => ({
      ...page,
      kind: page.kind as FormSite["pages"][number]["kind"],
      ...(final ? { final } : {}),
      blocks: page.blocks.map((block) =>
        (ACTION_BLOCKS.has(block.type) && !block.action ? { ...block, action: { kind: "none" } } : block) as unknown as SiteBlock,
      ),
    })),
  }
}

const questionFrom = ({ match, ...question }: ApiFormContent["questions"][number]) =>
  (match.weight || match.ideal?.length ? { ...question, match } : question) as FormQuestion

// The list leaves the content out: such a form has no site until it is opened.
export function fromView(view: ApplicationFormView, owner: FormOwner): ApplicationForm {
  return {
    id: view.id,
    organizationId: owner.organizationId,
    organizationName: owner.organizationName,
    scope: "brand",
    title: view.name,
    description: "",
    status: STATUS[view.status] ?? "rascunho",
    version: view.version,
    isDefault: view.isDefault,
    questions: view.content ? view.content.questions.map(questionFrom) : [],
    site: view.content ? siteFrom(view.content) : undefined,
    createdAt: view.createdAt.slice(0, 10),
    updatedAt: view.updatedAt.slice(0, 10),
  }
}

export async function listForms(request: Request, owner: FormOwner) {
  return (await listApplicationForms(request)).map((view) => fromView(view, owner))
}

export type SaveFormResult =
  | { status: "saved"; form: ApplicationForm; warnings: string[] }
  // Another Member saved first: reload, the local edits stay on screen.
  | { status: "conflict" }
  // pageId is where the builder shows the question or page at fault.
  | { status: "invalid"; code: string; questionId?: string; pageId?: string }

function pageOf(site: FormSite | undefined, field: string) {
  return site?.pages.find(
    (page) => page.id === field || page.blocks.some((block) => block.type === "field" && block.questionId === field),
  )?.id
}

export async function saveForm(request: Request, form: ApplicationForm): Promise<SaveFormResult> {
  try {
    const saved = await updateApplicationForm(request, form.id, form.version ?? 1, form.title, toContent(form))
    return { status: "saved", form: fromView(saved, form), warnings: saved.warnings ?? [] }
  } catch (err) {
    if (!(err instanceof ApiError)) throw err
    if (err.code === "application_form_version_conflict") return { status: "conflict" }
    if (err.status !== 422 && err.status !== 413) throw err
    const questionId = form.questions.some((question) => question.id === err.field) ? err.field : undefined
    const pageId = err.field ? pageOf(form.site, err.field) : undefined
    return { status: "invalid", code: err.code, ...(questionId ? { questionId } : {}), ...(pageId ? { pageId } : {}) }
  }
}

// identity creates a blank form; the starter the Member picked goes in the
// first save. A starter identity rejects leaves the blank form, which the
// Member edits and saves again.
export async function createForm(request: Request, owner: FormOwner, title: string, starter: Pick<ApplicationForm, "questions" | "site">) {
  const created = fromView(await createApplicationForm(request, title), owner)
  const saved = await saveForm(request, { ...created, ...starter })
  return saved.status === "saved" ? saved.form : created
}

// name is null when the Campaign could not be read.
export type ArchiveResult = { status: "archived" } | { status: "is_default" } | { status: "in_use"; campaigns: { id: string; name: string | null }[] }

export async function archiveForm(request: Request, id: string): Promise<ArchiveResult> {
  try {
    await archiveApplicationForm(request, id)
    return { status: "archived" }
  } catch (err) {
    if (!(err instanceof ApiError)) throw err
    if (err.code === "application_form_is_default") return { status: "is_default" }
    if (err.code !== "application_form_in_use") throw err
    const ids = Array.isArray(err.problem?.campaignIds) ? (err.problem.campaignIds as string[]) : []
    const campaigns = await Promise.all(
      ids.map((campaignId) =>
        getCampaign(request, campaignId).then(
          (campaign) => ({ id: campaignId, name: campaign.name ?? null }),
          () => ({ id: campaignId, name: null }),
        ),
      ),
    )
    return { status: "in_use", campaigns }
  }
}

const WARNINGS: Record<string, string> = {
  long_form: "Este formulário tem mais de 8 perguntas. Formulários longos convertem menos, mas você pode publicar assim mesmo.",
}

export function formWarningText(code: string) {
  return WARNINGS[code] ?? code
}

const ERRORS: Record<string, string> = {
  application_form_forbidden_question:
    "A pergunta marcada fala de raça, religião, saúde, política, sindicato ou vida sexual, o que não é permitido. Reescreva ou remova a pergunta.",
  application_form_invalid_content: "Confira as páginas: todo link precisa começar com https:// e todo botão precisa levar a uma página.",
  application_form_content_too_large: "O formulário ficou grande demais para salvar. Remova imagens ou páginas.",
  application_form_version_conflict: "Outro Membro salvou este formulário antes. Recarregue a página para ver a versão nova.",
  application_form_archived: "Este formulário está arquivado e não pode mais ser editado.",
  application_form_is_default: "Este é o formulário padrão da Marca e não pode ser arquivado.",
}

// null: the caller falls back to the generic API message.
export function formErrorText(code: string): string | null {
  return ERRORS[code] ?? null
}
