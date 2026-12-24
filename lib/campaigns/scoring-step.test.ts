import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { BrandScoringRule } from "../api/scoring"
import type { CampaignView } from "../api/campaigns"
import { ApiError } from "../api/client"
import { saveDraft } from "./save-draft"
import { reuseInto } from "./reuse"
import { fromApi, toApi } from "./api-mapping"
import { everyOneViolation, modeOptions, newRule, ruleText, ruleValid, scoringErrorText, scoringRows, setRule, type CampaignScoringRule } from "./scoring-step"

function brand(overrides: Partial<BrandScoringRule> = {}): BrandScoringRule {
  return { factTypeKey: "link_click", name: "Clique no link", kind: "link_click", points: 1, suggestedPoints: 1, customized: false, ...overrides }
}

const STORY: CampaignScoringRule = { factTypeKey: "post_stories", mode: "unidade", points: 3 }
const REEL: CampaignScoringRule = { factTypeKey: "post_reels", mode: "fatia", points: 2, every: 5 }

describe("campaign scoring step", () => {
  it("mapeia story PER_UNIT 3 e reel PER_BLOCK 2 a cada 5 para scoringRules", () => {
    const body = toApi({ name: "Black Friday", scoringRules: [STORY, REEL] })

    assert.deepEqual(body.scoringRules, [
      { factTypeKey: "post_stories", mode: "PER_UNIT", points: 3 },
      { factTypeKey: "post_reels", mode: "PER_BLOCK", points: 2, every: 5 },
    ])
  })

  it("volta do GET com as mesmas Regras, e uma Campanha antiga sem scoringRules herda tudo", () => {
    const view: CampaignView = {
      id: "c1",
      status: "DRAFT",
      updatedAt: "2026-12-14T12:00:00Z",
      version: 3,
      scoringRules: [
        { factTypeKey: "post_reels", mode: "PER_BLOCK", points: 2, every: 5 },
        { factTypeKey: "post_stories", mode: "PER_UNIT", points: 3, every: null },
      ],
    }

    assert.deepEqual(fromApi(view).draft.scoringRules, [REEL, STORY])
    const old = fromApi({ id: "c2", status: "DRAFT", updatedAt: "2026-12-14T12:00:00Z", version: 1 }).draft
    assert.equal(old.scoringRules, undefined)
    // The server replaces the whole list: an old Campaign saves an empty one.
    assert.deepEqual(toApi(old).scoringRules, [])
  })

  it("Tipo de fato sem regra mostra o valor da Marca como herdado", () => {
    const rows = scoringRows([brand({ points: 1 }), brand({ factTypeKey: "post_stories", name: "Story", kind: "post", points: 2 })], [STORY])

    assert.equal(ruleText(rows[0]), "1 · herdado da Marca")
    assert.equal(rows[0].rule, undefined)
    assert.equal(ruleText(rows[1]), "3 por unidade")
    assert.equal(ruleText({ ...rows[0], brandPoints: null }), "Sem valor · herdado da Marca")
  })

  it("métrica de publicação só oferece fatia", () => {
    const rows = scoringRows([brand()], [])
    const reach = rows.find((row) => row.key === "post_metric_reach")!

    assert.ok(reach.perBlockOnly)
    assert.deepEqual(modeOptions(reach), ["fatia"])
    assert.equal(newRule(reach).mode, "fatia")
    assert.deepEqual(modeOptions(rows[0]), ["unidade", "fatia"])
    assert.equal(ruleText({ ...reach, rule: { factTypeKey: "post_metric_reach", mode: "fatia", points: 2, every: 5000 } }), "2 a cada 5000")
  })

  it("não lista a Indicação e mantém uma Regra salva de Tipo de fato fora da tabela", () => {
    const orphan: CampaignScoringRule = { factTypeKey: "old_delivery", mode: "unidade", points: 4 }
    const rows = scoringRows([brand(), brand({ factTypeKey: "referral", name: "Indicação", kind: "referral" })], [orphan])

    assert.equal(rows.some((row) => row.key === "referral"), false)
    assert.equal(rows.at(-1)?.rule, orphan)
  })

  it("trocar e tirar uma Regra mexe só no Tipo de fato dela", () => {
    const changed = setRule([STORY, REEL], "post_stories", { ...STORY, points: 5 })
    assert.deepEqual(changed, [REEL, { ...STORY, points: 5 }])
    assert.deepEqual(setRule(changed, "post_reels", undefined), [{ ...STORY, points: 5 }])
  })

  it("recusa pontos negativos e fatia sem tamanho antes de salvar", () => {
    assert.ok(ruleValid(STORY))
    assert.ok(ruleValid({ ...STORY, points: 0 }))
    assert.equal(ruleValid({ ...STORY, points: -1 }), false)
    assert.equal(ruleValid({ ...STORY, points: 1.5 }), false)
    assert.equal(ruleValid({ ...REEL, every: 0 }), false)
    assert.equal(ruleValid({ ...REEL, every: undefined }), false)
  })

  it("explica em pt-BR os 422 da pontuação", () => {
    assert.equal(scoringErrorText("fact_type_per_block_only"), "Métrica de publicação só pontua por fatia.")
    assert.equal(scoringErrorText("campaign_invalid_period"), null)
    assert.equal(scoringErrorText(undefined), null)
  })

  it("Entrega personalizada trava a fatia em 1; os outros Tipos de fato não mudam", () => {
    const rows = scoringRows(
      [brand({ factTypeKey: "cd_1", name: "Resenha", kind: "custom_delivery" }), brand({ factTypeKey: "post_reels", name: "Reel", kind: "post" })],
      []
    )
    const [delivery, reel] = rows

    assert.ok(delivery.everyOneOnly)
    assert.equal(newRule(delivery, "fatia").every, 1)
    assert.equal(reel.everyOneOnly, false)
    assert.equal(rows.find((row) => row.key === "post_metric_reach")!.everyOneOnly, false)
    assert.equal(everyOneViolation({ ...reel, rule: REEL }), false)
  })

  it("Regra antiga a cada N > 1 em Entrega personalizada abre e é sinalizada", () => {
    const old: CampaignScoringRule = { factTypeKey: "cd_1", mode: "fatia", points: 2, every: 5 }
    const [delivery] = scoringRows([brand({ factTypeKey: "cd_1", kind: "custom_delivery" })], [old])

    assert.equal(delivery.rule, old)
    assert.ok(everyOneViolation(delivery))
    assert.equal(everyOneViolation({ ...delivery, rule: { ...old, every: 1 } }), false)
    assert.equal(everyOneViolation({ ...delivery, rule: { factTypeKey: "cd_1", mode: "unidade", points: 2 } }), false)
    assert.deepEqual(toApi({ name: "x", scoringRules: [old] }).scoringRules, [{ factTypeKey: "cd_1", mode: "PER_BLOCK", points: 2, every: 5 }])
  })

  it("explica o 422 custom_delivery_every_one_only", () => {
    assert.match(scoringErrorText("custom_delivery_every_one_only") ?? "", /Entrega personalizada/)
  })

  it("Campanha reaproveitada com N > 1 vai como nova, e o 422 leva ao passo de pontuação", async () => {
    const old: CampaignScoringRule = { factTypeKey: "cd_1", mode: "fatia", points: 2, every: 5 }
    const reused = reuseInto({}, { name: "Velha (cópia)", scoringRules: [old], campaignId: "c1", version: 4 })
    const calls: { method: string; body?: unknown }[] = []
    const request = async (method: string, _path: string, body?: unknown): Promise<never> => {
      calls.push({ method, body })
      throw new ApiError(422, "custom_delivery_every_one_only")
    }

    const result = await saveDraft(request as never, reused)

    assert.equal(calls[0].method, "POST")
    assert.deepEqual(result, { status: "invalid", code: "custom_delivery_every_one_only", stepId: "scoring" })
  })
})
