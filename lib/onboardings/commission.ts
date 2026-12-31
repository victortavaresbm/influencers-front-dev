// How the Commission of a Final Acceptance is shown. The rates come from the
// server as they are: nothing here works out which one is in force.
import type { FinalAcceptanceCommission } from "../api/final-acceptance"
import type { MessageKey } from "../i18n"

export interface CommissionLine {
  labelKey: MessageKey
  valueKey: MessageKey
  vars?: { rate: string }
}

const INTL_LOCALE = { pt: "pt-BR", en: "en-US", es: "es" } as const

function line(labelKey: MessageKey, { platform, rateBps }: FinalAcceptanceCommission, locale: keyof typeof INTL_LOCALE): CommissionLine {
  if (!platform) return { labelKey, valueKey: "entry.summary.commissionNone" }
  // 0 is a rate.
  if (rateBps === undefined) return { labelKey, valueKey: "entry.summary.commissionUnset" }
  const rate = new Intl.NumberFormat(INTL_LOCALE[locale], { style: "percent", maximumFractionDigits: 2 }).format(rateBps / 10000)
  return { labelKey, valueKey: "entry.summary.commissionPerSale", vars: { rate } }
}

// Without `sent` the version predates the information: nothing is shown, which
// is not the same as "no Commission". `current` comes only while it waits, so
// after the acceptance the one sent must not read as the one in force.
export function commissionLines(
  sent: FinalAcceptanceCommission | undefined,
  current: FinalAcceptanceCommission | undefined,
  locale: keyof typeof INTL_LOCALE,
  accepted = false
): { lines: CommissionLine[]; noteKey: MessageKey | null } {
  if (!sent) return { lines: [], noteKey: null }
  if (accepted && sent.platform) {
    return { lines: [line("entry.summary.commissionSent", sent, locale)], noteKey: "entry.summary.commissionAccepted" }
  }
  if (!current || (current.platform === sent.platform && current.rateBps === sent.rateBps)) {
    return { lines: [line("entry.summary.commission", sent, locale)], noteKey: null }
  }
  return {
    lines: [line("entry.summary.commissionSent", sent, locale), line("entry.summary.commissionCurrent", current, locale)],
    noteKey: current.platform && current.rateBps === undefined ? "entry.summary.commissionUnsetNote" : "entry.summary.commissionChanged",
  }
}
