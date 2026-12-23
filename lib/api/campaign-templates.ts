// The Brand's saved Campaign templates, from gamification.
import type { CampaignBody, CampaignView } from "./campaigns"
import type { HttpMethod } from "./client"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export const CAMPAIGN_TEMPLATES = "/v1/gamification/marca/campaign-templates"

export interface CampaignTemplate {
  id: string
  name: string
  createdAt: string
}

const templatePath = (id: string) => `${CAMPAIGN_TEMPLATES}/${encodeURIComponent(id)}`

export async function listCampaignTemplates(request: Request) {
  const page = await request<{ items?: CampaignTemplate[] } | null>("GET", CAMPAIGN_TEMPLATES)
  return page?.items ?? []
}

export function createCampaignTemplate(request: Request, name: string, content: CampaignBody) {
  return request<CampaignTemplate>("POST", CAMPAIGN_TEMPLATES, { name, content })
}

export function getCampaignTemplate(request: Request, id: string) {
  return request<CampaignTemplate & { content: Partial<CampaignView> }>("GET", templatePath(id))
}

export function deleteCampaignTemplate(request: Request, id: string) {
  return request<void>("DELETE", templatePath(id))
}
