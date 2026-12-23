import { autofillSystemPrompt, completeCampaignPlan, enrichCompany, sanitizeCompany, sanitizeSuggestion } from "@/lib/campaigns/autofill"
import { BRIEF_MAX_TOTAL_BYTES, briefFilesError } from "@/lib/campaigns/brief-files"
import { readBriefFiles } from "@/lib/campaigns/read-files"
import { readCompanySite } from "@/lib/campaigns/read-website"
import { withSession } from "@/lib/auth/require-session"
import { currentUserId } from "@/lib/auth/server-session"

export const maxDuration = 60

function parseJson(content: string) {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/)
  const raw = fenced?.[1] ?? content
  return JSON.parse(raw) as unknown
}

// Refused without a session before any external call.
export const POST = withSession(currentUserId, async (request: Request) => {
  const key = process.env.OPENROUTER_API_KEY
  if (!key) {
    return Response.json({ error: "A chave do OpenRouter não está configurada." }, { status: 500 })
  }
  // A little over the files' own limit, for the form around them.
  if (Number(request.headers.get("content-length") ?? 0) > BRIEF_MAX_TOTAL_BYTES + 1024 * 1024) {
    return Response.json({ error: "Os arquivos juntos passam de 20 MB." }, { status: 413 })
  }
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return Response.json({ error: "Não foi possível ler o pedido." }, { status: 400 })
  }
  const website = String(form.get("website") ?? "").trim()
  const organizationName = String(form.get("organizationName") ?? "").slice(0, 120)
  const files = form.getAll("files").filter((item): item is File => item instanceof File)
  if (!website && files.length === 0) {
    return Response.json({ error: "Informe o site da marca ou envie um arquivo para a IA ler." }, { status: 400 })
  }
  const filesError = briefFilesError(files)
  if (filesError) return Response.json({ error: filesError }, { status: 400 })

  const [site, read] = await Promise.all([website ? readCompanySite(website) : null, readBriefFiles(files, key)])
  if (!site && !read.text && read.parts.length === 0) {
    const error = files.length > 0
      ? "Não consegui ler os arquivos enviados. Confira se eles abrem e têm texto."
      : "Não consegui ler texto nesse site. Se for uma página de vídeo (VSL), envie o briefing em arquivo."
    return Response.json({ error }, { status: 422 })
  }
  const unread = [...(website && !site ? [website] : []), ...read.unread]
  const source = {
    url: site?.url ?? "",
    title: site?.title || organizationName || "Marca",
    text: [site?.text, read.text].filter(Boolean).join("\n\n"),
  }
  const model = process.env.OPENROUTER_MODEL || "openai/gpt-4.1-mini"
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: autofillSystemPrompt() },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: JSON.stringify({
                website: source.url,
                pageTitle: source.title,
                organizationName,
                siteText: site?.text ?? "",
                fileText: read.text,
                filled: {},
              }),
            },
            ...read.parts,
          ],
        },
      ],
      response_format: { type: "json_object" },
    }),
  })
  if (!response.ok) {
    return Response.json({ error: "O OpenRouter não respondeu. Tente de novo em instantes." }, { status: 502 })
  }
  const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] }
  const content = payload.choices?.[0]?.message?.content
  if (!content) {
    return Response.json({ error: "A resposta da IA veio vazia." }, { status: 502 })
  }
  try {
    const parsed = parseJson(content) as Record<string, unknown>
    const rawCompany = sanitizeCompany(parsed.company, source.url, source.title) ?? {
      name: source.title,
      summary: source.text.replace(/^Title:.*$/m, "").replace(/\s+/g, " ").trim().slice(0, 500),
      products: [],
      source: source.url,
    }
    const company = enrichCompany(rawCompany, source.url, source.text)
    const draft = completeCampaignPlan(sanitizeSuggestion(parsed), company, source.url, source.text)
    return Response.json({ draft, company, unread })
  } catch {
    return Response.json({ error: "A IA não devolveu um rascunho válido." }, { status: 502 })
  }
})
