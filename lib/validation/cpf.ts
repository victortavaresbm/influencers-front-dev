// CPF check digits (mod 11). Pure, so it runs under `node --test`.
export function cpfDigits(value: string) {
  return value.replace(/\D/g, "")
}

export function isValidCpf(value: string) {
  const digits = cpfDigits(value)
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false
  const nums = [...digits].map(Number)
  const check = (length: number) => {
    const sum = nums.slice(0, length).reduce((acc, n, i) => acc + n * (length + 1 - i), 0)
    const rest = (sum * 10) % 11
    return rest === 10 ? 0 : rest
  }
  return check(9) === nums[9] && check(10) === nums[10]
}
