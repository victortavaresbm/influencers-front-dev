// Which tab of the Brand's Financeiro a link opens (`?tab=`). One that is not on
// screen would show an empty page, so it falls back to the first. Pure.
export function financialTab(requested: string | null, shown: readonly string[]) {
  return requested && shown.includes(requested) ? requested : "closings"
}
