// CNPJ check digits (mod 11), numeric or alphanumeric (2026 format: the first
// 12 characters may be letters, each worth its char code minus 48; the two
// check digits stay numeric). Pure, so it runs under `node --test`.
export function cnpjCharacters(value: string) {
  return value.replace(/[.\/\-\s]/g, "").toUpperCase()
}

const WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

export function isValidCnpj(value: string) {
  const chars = cnpjCharacters(value)
  if (!/^[0-9A-Z]{12}\d{2}$/.test(chars) || /^(.)\1{13}$/.test(chars)) return false
  const nums = [...chars].map((c) => c.charCodeAt(0) - 48)
  const check = (length: number) => {
    const weights = WEIGHTS.slice(WEIGHTS.length - length)
    const rest = nums.slice(0, length).reduce((acc, n, i) => acc + n * weights[i], 0) % 11
    return rest < 2 ? 0 : 11 - rest
  }
  return check(12) === nums[12] && check(13) === nums[13]
}

// What a Marca's CNPJ must be today: the identity takes 14 digits only
// (invalid_cnpj otherwise), so the 2026 alphanumeric CNPJ waits until it
// accepts the new format.
export function isBrandCnpj(value: string) {
  return /^\d{14}$/.test(cnpjCharacters(value)) && isValidCnpj(value)
}
