import type { AutofillSuggestion, CompanyProfile } from "@/lib/campaigns/autofill"

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

export type ResearchResult =
  | { status: "ok"; company: CompanyProfile; suggestion: AutofillSuggestion }
  | { status: "error"; message: string }

// Asks the autofill route to read the brand's site. The route requires a
// session, which is what bounds the AI cost while there is no billing.
export async function researchCompany(
  fetchImpl: Fetch,
  input: { website: string; organizationName: string }
): Promise<ResearchResult> {
  const response = await fetchImpl("/api/campaigns/autofill", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  })
  const body = await response.json()
  if (!response.ok) {
    return { status: "error", message: typeof body.error === "string" ? body.error : "Não foi possível ler a empresa." }
  }
  if (!body.company || !body.draft) return { status: "error", message: "A pesquisa da empresa veio incompleta." }
  return { status: "ok", company: body.company, suggestion: body.draft }
}
