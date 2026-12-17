// The public form page (/lp/<id>, or through a Campaign) built from what
// identity serves anyone: the builder's site to render, and what the visitor
// may do there. No score, weight or rule reaches this page (architecture#49,
// rule 8). Pure, for `node --test`.
import type { PublicApplicationForm, PublicNotice } from "../api/public-application-forms"
import { loginRedirect } from "../auth/public-routes"
import type { MessageKey } from "../i18n"
import type { ApplicationForm, FormQuestion } from "../mock-data/forms"
import { siteFrom } from "./form-api"

// The public page has no name and no Brand: the theme is its face.
export function publicFormToForm(page: PublicApplicationForm): ApplicationForm {
  const content = page.content ?? { pages: [], questions: [], theme: {}, flow: { entryPageId: "" } }
  return {
    id: page.formId ?? "",
    organizationId: "",
    organizationName: "",
    scope: "brand",
    title: "",
    description: "",
    status: "publicado",
    version: page.version,
    questions: content.questions as FormQuestion[],
    // The fallback page and the rules stay on the server.
    site: siteFrom({ ...content, questions: [], flow: { entryPageId: content.flow.entryPageId, rules: [] } }),
    createdAt: "",
    updatedAt: "",
  }
}

export type PublicViewer = "anonymous" | "creator" | "brand"

export interface PublicPageLock {
  // Answers and the send are off.
  locked: boolean
  preview?: boolean
  message: MessageKey
  // Only for whoever may still apply after signing in.
  loginHref?: string
  // A Campaign closed to applications: the Brand's own form may still take one.
  brandHref?: string
}

// A notice closes the page to everyone. Otherwise the Brand previews and an
// anonymous visitor signs in first, coming back to this page. A signed-in
// Creator answers and sends through identity (architecture#49, flow 3).
export function publicPageLock(notice: PublicNotice, viewer: PublicViewer, pathname: string, search: string, formId?: string): PublicPageLock {
  if (notice === "campaign_unavailable") {
    return { locked: true, message: "forms.campaignUnavailable", brandHref: formId ? `/lp/${encodeURIComponent(formId)}` : undefined }
  }
  if (notice === "campaign_pending") return { locked: true, message: "forms.campaignPending" }
  if (notice === "closed") return { locked: true, message: "forms.noLongerAccepting" }
  if (notice === "brand_suspended") return { locked: true, message: "forms.brandSuspended" }
  if (viewer === "brand") return { locked: true, preview: true, message: "forms.previewMode" }
  if (viewer === "anonymous") return { locked: true, message: "forms.loginToApply", loginHref: loginRedirect(pathname, search) }
  return { locked: false, message: "forms.shareProfile" }
}
