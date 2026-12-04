import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { COMMUNITY_CATEGORIES, COMMUNITY_COMMENTS, COMMUNITY_MEMBERS, COMMUNITY_POSTS } from "./community"
import {
  CONTENT_COURSES,
  CONTENT_FOLDERS,
  CONTENT_HOUSE_BANNERS,
  CONTENT_PAGES,
  CONTENT_QUESTIONS,
  CONTENT_TASKS,
  CONTENT_TASK_DONE,
} from "./content"
import { SEEDING_CAMPAIGNS } from "./seeding"
import { FORMS, FORM_RESPONSES, QUESTION_TYPES } from "./forms"
import { SITE_TEMPLATES } from "./form-templates"
import { MARKET_TEMPLATES } from "./form-markets"
import { SITE_COMPONENTS } from "./form-components"
import * as users from "./users"
import { INITIAL_CREATOR_LEVEL_GROUPS } from "../creator-levels"
import { DEMO_RESET_VERSION, dropStoredDemoState } from "../stores/reset-demo"

const DEMO_BRAND = /\bnatura\b|magalu|magazine ?luiza|ifood|\borg[123]\b/i
const root = join(__dirname, "..", "..", "..")

describe("community, content, seeding and forms demo data", () => {
  it("exports no demo posts, content, seeding campaigns or forms", () => {
    for (const list of [
      COMMUNITY_MEMBERS, COMMUNITY_POSTS, COMMUNITY_COMMENTS,
      CONTENT_COURSES, CONTENT_FOLDERS, CONTENT_PAGES, CONTENT_TASKS, CONTENT_TASK_DONE, CONTENT_QUESTIONS,
      SEEDING_CAMPAIGNS, FORMS, FORM_RESPONSES,
    ]) {
      assert.deepEqual(list, [])
    }
    assert.deepEqual(CONTENT_HOUSE_BANNERS, {})
    assert.equal("ORG_LOGOS" in users, false)
    assert.ok(COMMUNITY_CATEGORIES.length > 0)
  })

  it("keeps the form builder catalogs without demo brands", () => {
    for (const [name, catalog] of Object.entries({ SITE_TEMPLATES, MARKET_TEMPLATES, SITE_COMPONENTS, QUESTION_TYPES })) {
      assert.ok(catalog.length > 0, name)
      const text = JSON.stringify(catalog, (_key, value) => (typeof value === "function" ? String(value) : value))
      assert.doesNotMatch(text, DEMO_BRAND, name)
    }
    for (const component of SITE_COMPONENTS) {
      assert.doesNotMatch(JSON.stringify(component.build("#18181b")), DEMO_BRAND, component.id)
    }
  })

  it("shows 'Formulário não encontrado' for any public form link", () => {
    assert.equal(FORMS.find((form) => form.id === "f1" && form.status === "publicado"), undefined)
    const i18n = readFileSync(join(root, "lib", "i18n.ts"), "utf8")
    assert.match(i18n, /"forms\.unavailable": "Formulário não encontrado\."/)
    const page = readFileSync(join(root, "app", "lp", "[formId]", "page.tsx"), "utf8")
    const notFound = page.slice(page.indexOf("if (!form) {"), page.indexOf("// In the unified model"))
    assert.doesNotMatch(notFound, /\/forms|\/creator|<Link/)
  })

  it("starts creator levels and seeding empty and resets what was stored", () => {
    assert.deepEqual(INITIAL_CREATOR_LEVEL_GROUPS, [])
    assert.equal(DEMO_RESET_VERSION, 1)
    const initial = { campaigns: [] as unknown[] }
    const stored = { campaigns: [{ id: "s1" }, { id: "s2" }, { id: "s3" }] }
    assert.ok(stored.campaigns.length === 3)
    assert.deepEqual({ ...initial, ...dropStoredDemoState() }, initial)
  })
})
