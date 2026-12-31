// The tabs on screen for who is signed in; no role while the Marca loads.
// Comissões already earned stay visible without the Módulo; the rate does not.
export function financialTabs(role: "owner" | "manager" | undefined, modules: readonly string[] = []) {
  return [
    "closings",
    "charges",
    ...(role ? ["commissions"] : []),
    ...(role && modules.includes("finance") ? ["commission"] : []),
    ...(role === "owner" ? ["profile"] : []),
  ]
}

// Which tab of the Brand's Financeiro a link opens (`?tab=`). One that is not on
// screen would show an empty page, so it falls back to the first. Pure.
export function financialTab(requested: string | null, shown: readonly string[]) {
  return requested && shown.includes(requested) ? requested : "closings"
}
