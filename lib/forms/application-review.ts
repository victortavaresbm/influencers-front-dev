// The Brand's review of an application form's applications with a real
// account. Pure, so it runs under `node --test` without Next.
import type { ApplicationAnswers } from "../api/application-forms"
import type { LeadDecision } from "../mock-data/forms"

// The optional columns, by their name in identity's CSV. Which ones show is
// the Member's local preference, never sent to identity but in the export.
export const REVIEW_COLUMNS = ["email", "phone", "stage", "origin", "campaignIds"] as const

// The table always shows the lead, its score, its status and its date.
const FIXED_COLUMNS = ["name", "score", "status", "createdAt"]

export function exportColumns(columns: readonly string[], hidden: readonly string[]) {
  return [...FIXED_COLUMNS, ...columns.filter((column) => !hidden.includes(column))]
}

export function reviewDecision(status: string): LeadDecision {
  if (status === "approved") return "aceito"
  if (status === "rejected") return "rejeitado"
  return "pendente"
}

export interface AnswerRow {
  id: string
  title: string
  text: string
  // The options of the version the Creator answered, the chosen ones marked.
  options: { label: string; chosen: boolean }[]
}

// One row per question of the version answered, in its order.
export function answerRows(detail: ApplicationAnswers, labels: { yes: string; no: string; empty: string }): AnswerRow[] {
  return detail.questions.map((question) => {
    const value = detail.answers[question.id]
    const chosen = Array.isArray(value) ? value : value ? [value] : []
    let text = chosen.filter((item) => item.trim()).join(", ") || labels.empty
    if (question.type === "yes_no" && (value === "yes" || value === "no")) text = labels[value]
    const options = (question.options ?? []).map((label) => ({ label, chosen: chosen.includes(label) }))
    return { id: question.id, title: question.title, text, options }
  })
}
