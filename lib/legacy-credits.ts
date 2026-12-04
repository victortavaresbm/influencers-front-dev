// Browser-only credit balances were dropped: AI, push and community no longer
// spend credits until real billing exists. This clears what older builds saved.
export const LEGACY_CREDITS_KEY = "wesell-credits"

export function forgetLegacyCredits(storage: Pick<Storage, "removeItem">) {
  storage.removeItem(LEGACY_CREDITS_KEY)
}
