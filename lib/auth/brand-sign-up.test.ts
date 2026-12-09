import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { CreatorRegistration } from "../api/creator-registration"
import {
  BRAND_REGISTER_HOME,
  CREATOR_APP_HOME,
  accountSide,
  afterSignUpUrl,
  inviteFrom,
  isBrandSignUpPath,
  signUpSide,
} from "./creator-routing"
import { isPublicPath } from "./public-routes"

const activeCreator: CreatorRegistration = {
  creatorId: "c-1",
  status: "active",
  pendingSteps: [],
  marketing: false,
  optIn: { status: "valid" },
}

describe("brand sign-up entry", () => {
  it("afterSignUpUrl com intenção de Marca leva à rota de cadastro de Marca", () => {
    assert.equal(isPublicPath("/signup"), true)
    assert.equal(signUpSide("?as=brand"), "brand")
    assert.equal(afterSignUpUrl(null, signUpSide("?as=brand")), BRAND_REGISTER_HOME)
    assert.equal(isBrandSignUpPath(new URL(afterSignUpUrl(null, "brand"), "https://app.example.com").pathname), true)
    // A stray invite does not turn the Brand sign-up into the Creator one.
    assert.equal(afterSignUpUrl(inviteFrom("?invite=tok-123&as=brand"), "brand"), BRAND_REGISTER_HOME)
  })

  it("keeps the Creator sign-up as the default intent", () => {
    assert.equal(signUpSide(""), "creator")
    assert.equal(signUpSide("?as=admin"), "creator")
    assert.equal(afterSignUpUrl(null, signUpSide("")), "/creator/register")
    assert.equal(isPublicPath(BRAND_REGISTER_HOME), false)
  })

  it("accountSide devolve brand na rota de cadastro de Marca, mesmo com registro de Creator", () => {
    const account = { registration: activeCreator, brands: 0, invitations: 0 }
    assert.equal(accountSide({ ...account, pathname: BRAND_REGISTER_HOME }), "brand")
    assert.equal(accountSide({ ...account, pathname: `${BRAND_REGISTER_HOME}/` }), "brand")
    assert.equal(accountSide({ ...account, pathname: "/brand/registered" }), "creator")
  })

  it("Creator ativo vê a ação Criar Marca e não perde o app de Creator", () => {
    const account = { registration: activeCreator, brands: 0, invitations: 0 }
    // The action leads to the Brand registration, which opens as the Brand side...
    assert.equal(accountSide({ ...account, pathname: BRAND_REGISTER_HOME }), "brand")
    // ...while every other page keeps the same login in the Creator app.
    assert.equal(accountSide({ ...account, pathname: CREATOR_APP_HOME }), "creator")
    assert.equal(accountSide({ ...account, pathname: "/" }), "creator")
  })

  it("keeps the Creator registration pages on the Creator side, a Member included", () => {
    assert.equal(accountSide({ registration: null, brands: 1, invitations: 0, pathname: "/creator/register/consents" }), "creator")
  })
})
