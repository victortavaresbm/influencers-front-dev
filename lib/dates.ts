const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/

/** Formats YYYY-MM-DD (or an ISO datetime) as DD/MM/YYYY. */
export function formatDateBR(value?: string | null): string {
  if (!value) return ""
  const match = value.trim().match(ISO_DATE)
  if (!match) return value
  return `${match[3]}/${match[2]}/${match[1]}`
}

export function formatDateRangeBR(
  start?: string | null,
  end?: string | null,
  empty = "A definir",
): string {
  const startLabel = formatDateBR(start)
  const endLabel = formatDateBR(end)
  if (startLabel && endLabel) return `${startLabel} → ${endLabel}`
  return startLabel || endLabel || empty
}

const BRASILIA = "America/Sao_Paulo"

function brasiliaParts(instant: Date) {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: BRASILIA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant)
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? ""
  return { date: `${get("day")}/${get("month")}/${get("year")}`, time: `${get("hour")}:${get("minute")}` }
}

/**
 * Formats an instant as "DD/MM/YYYY às HH:mm" in Brasília time. An instant at
 * midnight is the end of the day before, not the start of a new one: it shows
 * as 23:59 of that day, so a Campaign that ends on the 28th never reads as the
 * 29th. Empty for a missing or invalid value.
 */
export function formatDeadlineBR(value?: string | null): string {
  if (!value) return ""
  const instant = new Date(value)
  if (Number.isNaN(instant.getTime())) return ""
  let { date, time } = brasiliaParts(instant)
  if (time === "00:00") ({ date, time } = brasiliaParts(new Date(instant.getTime() - 60_000)))
  return `${date} às ${time}`
}
