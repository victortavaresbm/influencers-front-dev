// Stores that kept demo data in the browser bump their persist version to
// this one; their migrate drops what was stored, so the defaults apply.
export const DEMO_RESET_VERSION = 1

export function dropStoredDemoState(): Record<string, never> {
  return {}
}
