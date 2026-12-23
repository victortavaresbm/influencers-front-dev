import type { AutofillSuggestion, CompanyProfile } from "@/lib/campaigns/autofill"

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export type ResearchResult =
  | { status: "ok"; company: CompanyProfile; suggestion: AutofillSuggestion; unread: string[] }
  | { status: "error"; message: string }

// Asks the autofill route to read the brand's site and files. The route requires a
// session, which is what bounds the AI cost while there is no billing.
export async function researchCompany(
  fetchImpl: Fetch,
  input: { website: string; organizationName: string; files: File[] }
): Promise<ResearchResult> {
  const form = new FormData()
  form.set("website", input.website)
  form.set("organizationName", input.organizationName)
  for (const file of input.files) form.append("files", file)
  const response = await fetchImpl("/api/campaigns/autofill", {
    method: "POST",
    body: form,
  })
  const body = await response.json()
  if (!response.ok) {
    return { status: "error", message: typeof body.error === "string" ? body.error : "Não foi possível ler a empresa." }
  }
  if (!body.company || !body.draft) return { status: "error", message: "A pesquisa da empresa veio incompleta." }
  return { status: "ok", company: body.company, suggestion: body.draft, unread: Array.isArray(body.unread) ? body.unread : [] }
}
