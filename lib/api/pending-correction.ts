// A difference sent and not yet known to be recorded. It is kept in the browser,
// key and all, so that sending it again after a reload cannot record it twice.
import type { CorrectionInput, CorrectionRequest } from "./admin-billing"
import { ApiError } from "./client"

export type PendingStore = Pick<Storage, "getItem" | "setItem" | "removeItem">

// Reached only when used: the browser may refuse even the access.
export const browserStore: PendingStore = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key),
}

const storageKey = (closingId: string) => `admin.correction.pending.${closingId}`

export function pendingCorrection(store: PendingStore, closingId: string): CorrectionRequest | null {
  try {
    const value = JSON.parse(store.getItem(storageKey(closingId)) ?? "null")
    const whole =
      typeof value?.idempotencyKey === "string" &&
      Number.isSafeInteger(value.amountCents) &&
      typeof value.reason === "string" &&
      (typeof value.creatorId === "string" || value.subscription === true)
    return whole ? (value as CorrectionRequest) : null
  } catch {
    return null
  }
}

// Asked before sending again the copy on the screen: another tab may have
// discarded or replaced it, and its key would then record a second difference.
export const stillPending = (store: PendingStore, closingId: string, idempotencyKey: string) =>
  pendingCorrection(store, closingId)?.idempotencyKey === idempotencyKey

// Saved before it is sent. Null while another one still waits for an answer.
// Throws when the browser cannot keep it: then nothing should be sent.
export function beginCorrection(store: PendingStore, closingId: string, input: CorrectionInput, newKey: () => string = () => crypto.randomUUID()) {
  if (pendingCorrection(store, closingId)) return null
  const request: CorrectionRequest = { ...input, idempotencyKey: newKey() }
  store.setItem(storageKey(closingId), JSON.stringify(request))
  return request
}

export function forgetCorrection(store: PendingStore, closingId: string, idempotencyKey: string) {
  try {
    if (stillPending(store, closingId, idempotencyKey)) store.removeItem(storageKey(closingId))
  } catch {
    // It stays: sending it again is safe.
  }
}

// The API refused it, so this key recorded nothing and never will. A lost
// session or a failure on the way says nothing about an earlier send.
export const refusedForGood = (err: unknown) => err instanceof ApiError && [400, 404, 409].includes(err.status)
