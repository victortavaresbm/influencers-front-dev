import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { isValidCpf } from "./cpf"
import { isValidCnpj } from "./cnpj"

describe("CPF", () => {
  it("accepts valid check digits, with or without punctuation", () => {
    assert.equal(isValidCpf("529.982.247-25"), true)
    assert.equal(isValidCpf("52998224725"), true)
  })

  it("rejects wrong check digits", () => {
    assert.equal(isValidCpf("529.982.247-26"), false)
  })

  it("rejects repeated digits and the wrong length", () => {
    assert.equal(isValidCpf("111.111.111-11"), false)
    assert.equal(isValidCpf("5299822472"), false)
    assert.equal(isValidCpf(""), false)
  })
})

describe("CNPJ", () => {
  it("accepts valid check digits, numeric and alphanumeric", () => {
    assert.equal(isValidCnpj("11.222.333/0001-81"), true)
    assert.equal(isValidCnpj("11222333000181"), true)
    assert.equal(isValidCnpj("12.ABC.345/01DE-35"), true)
  })

  it("rejects wrong check digits", () => {
    assert.equal(isValidCnpj("11.222.333/0001-82"), false)
    assert.equal(isValidCnpj("12.ABC.345/01DE-36"), false)
  })

  it("rejects repeated characters and the wrong length", () => {
    assert.equal(isValidCnpj("00.000.000/0000-00"), false)
    assert.equal(isValidCnpj("1122233300018"), false)
  })
})
