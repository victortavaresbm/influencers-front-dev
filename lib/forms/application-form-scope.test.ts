import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { BLOCK_GROUPS, FIELD_PALETTE, QUIZ_PALETTE } from "../mock-data/form-site"
import { QUESTION_TYPES, questionsFromTemplate, type FormQuestion } from "../mock-data/forms"
import { SITE_TEMPLATES } from "../mock-data/form-templates"
import { MARKET_TEMPLATES } from "../mock-data/form-markets"
import { leadToSave } from "./lead-save"

const IDENTITY_TYPES = ["email", "phone", "social_links"]
const IDENTITY_TITLE = /e-?mail|telefone|whatsapp|\bnome\b|redes sociais/i

function identityQuestions(questions: FormQuestion[]) {
  return questions.filter((question) => IDENTITY_TYPES.includes(question.type) || IDENTITY_TITLE.test(question.title))
}

describe("application form scope (architecture#49 rules 1, 2 and 10)", () => {
  it("BLOCK_GROUPS não oferece html", () => {
    const offered: string[] = BLOCK_GROUPS.flatMap((group) => group.types)
    assert.ok(offered.length > 0)
    assert.equal(offered.includes("html"), false)
  })

  it("QUESTION_TYPES não tem email, phone nem social_links", () => {
    const types: string[] = [...QUESTION_TYPES, ...FIELD_PALETTE.map((entry) => entry.type), ...QUIZ_PALETTE]
    for (const type of IDENTITY_TYPES) assert.equal(types.includes(type), false, type)
    assert.ok(QUESTION_TYPES.includes("short_text"))
  })

  it("modelos não têm perguntas de identidade", () => {
    assert.ok(SITE_TEMPLATES.length > 0 && MARKET_TEMPLATES.length > 0)
    for (const template of SITE_TEMPLATES) {
      const site = template.build()
      assert.equal(site.pages.flatMap((page) => page.blocks).some((block) => block.type === "field"), false, template.id)
    }
    for (const template of MARKET_TEMPLATES) {
      assert.deepEqual(identityQuestions(template.build().questions), [], template.id)
    }
    for (const kind of ["blank", "creator", "affiliate"] as const) {
      assert.deepEqual(identityQuestions(questionsFromTemplate(kind)), [], kind)
    }
  })

  it("site-player não grava lead sem respondente", () => {
    const progress = { answers: [{ questionId: "q1", value: "Moda" }], stage: "pg_form", complete: false }
    assert.equal(leadToSave("form_1", undefined, progress), null)
    assert.equal(leadToSave("form_1", { creatorId: "", creatorName: "Ana", creatorHandle: "@ana" }, progress), null)
  })

  it("site-player grava o lead do Creator logado", () => {
    const respondent = { creatorId: "cr_1", creatorName: "Ana Teste", creatorHandle: "@ana.teste" }
    const lead = leadToSave("form_1", respondent, { answers: [], stage: "pg_thanks", complete: true })
    assert.deepEqual(lead, {
      formId: "form_1",
      creatorId: "cr_1",
      creatorName: "Ana Teste",
      creatorHandle: "@ana.teste",
      answers: [],
      stage: "pg_thanks",
      complete: true,
    })
  })
})
