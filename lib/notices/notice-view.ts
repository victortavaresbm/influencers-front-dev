// What a notice says and where it leads, by template. A template this version
// does not know reads as a generic text. Pure, for `node --test`.
import type { Notice, NoticeSide } from "../api/platform-notices"
import { campaignHref } from "../campaigns/list"
import type { MessageKey } from "../i18n"

type Payload = NonNullable<Notice["payload"]>

interface NoticeText {
  key: MessageKey
  vars: Record<string, string>
}

export interface NoticeView {
  textKey: MessageKey
  vars: Record<string, string>
  detail: NoticeText | null
  href: string | null
}

const CREATOR_ENTRIES = "/creator/applications"
const CREATOR_CAMPAIGNS = "/creator/campaigns"

const brandCampaign = (payload: Payload) => (payload.campaignId ? campaignHref(payload.campaignId) : null)
const creatorCampaign = (payload: Payload) =>
  payload.campaignId ? `${CREATOR_CAMPAIGNS}/${encodeURIComponent(payload.campaignId)}` : CREATOR_CAMPAIGNS

const HREF = {
  // The Brand's. The CRM's queue is where every request is decided.
  application_received: () => "/crm",
  final_acceptance_accepted: () => "/crm",
  final_acceptance_declined: () => "/crm",
  final_acceptance_expired: () => "/crm",
  onboarding_stalled: () => "/crm",
  coupon_activation_failed: () => "/coupons",
  campaign_participation_requested: () => "/crm",
  campaign_full: brandCampaign,
  // The Creator's. The payload has no Brand address, so the entry notices open
  // the list. A Campaign that went no further may not open: its request does.
  application_submitted: () => CREATOR_ENTRIES,
  application_approved: () => CREATOR_ENTRIES,
  application_rejected: () => CREATOR_ENTRIES,
  creator_welcome: () => CREATOR_ENTRIES,
  final_acceptance_pending: () => CREATOR_ENTRIES,
  contract_awaiting_signature: () => CREATOR_ENTRIES,
  final_acceptance_new_contract: () => CREATOR_ENTRIES,
  final_acceptance_reminder: () => CREATOR_ENTRIES,
  campaign_participation_approved: creatorCampaign,
  campaign_participation_rejected: () => CREATOR_CAMPAIGNS,
  campaign_participation_removed: () => CREATOR_CAMPAIGNS,
  campaign_participation_closed: () => CREATOR_CAMPAIGNS,
} satisfies Record<string, (payload: Payload) => string | null>

type Template = keyof typeof HREF

const REASON_KEY = {
  BY_BRAND: "notices.reason.BY_BRAND",
  APPLICATION_CAP: "notices.reason.APPLICATION_CAP",
  CAMPAIGN_CANCELLED: "notices.reason.CAMPAIGN_CANCELLED",
  CAMPAIGN_ENDED: "notices.reason.CAMPAIGN_ENDED",
} as const satisfies Record<string, MessageKey>

function noticeDetail({ reason, reapplyDate, expiresAt }: Payload): NoticeText | null {
  if (reason && Object.hasOwn(REASON_KEY, reason)) return { key: REASON_KEY[reason as keyof typeof REASON_KEY], vars: {} }
  if (reapplyDate) return { key: "notices.reapplyFrom", vars: { date: reapplyDate } }
  if (expiresAt) return { key: "notices.expiresAt", vars: { date: expiresAt } }
  return null
}

export function noticeView({ template, payload }: Notice): NoticeView {
  // Every known text names the Brand.
  if (!payload?.brand || !Object.hasOwn(HREF, template)) {
    return { textKey: "notices.generic", vars: {}, detail: null, href: null }
  }
  const known = template as Template
  return {
    textKey: `notices.${known}`,
    vars: { brand: payload.brand },
    detail: noticeDetail(payload),
    href: HREF[known](payload),
  }
}

// The Brand's notices have no read state on the server: none is "unread".
export function isUnread(notice: Notice, side: NoticeSide) {
  return side === "creator" && !notice.readAt
}

export function withRead(notices: Notice[], id: string, readAt: string) {
  return notices.map((notice) => (notice.id === id && !notice.readAt ? { ...notice, readAt } : notice))
}
