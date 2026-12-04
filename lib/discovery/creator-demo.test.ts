import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { CREATORS } from "../mock-data/creators"
import { CRM_LISTS, RELATIONSHIP_HISTORY } from "../mock-data/crm"
import { AGENCIES } from "../mock-data/agencies"
import { SAVED_CREATOR_IDS } from "../mock-data/saved-creators"
import { ENGAGEMENT_EVENTS } from "../mock-data/engagement"
import { DEMO_RESET_VERSION, dropStoredDemoState } from "../stores/reset-demo"
import { BRAND_CUSTOMER_IDS, brandCreatorIds, pendingApprovalCount } from "./scope"
import { DISCOVERY_HREF } from "./routes"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"

describe("creator demo data", () => {
  it("exports no demo creators, lists, agencies or engagement", () => {
    for (const list of [CREATORS, CRM_LISTS, RELATIONSHIP_HISTORY, AGENCIES, SAVED_CREATOR_IDS, ENGAGEMENT_EVENTS]) {
      assert.deepEqual(list, [])
    }
    assert.deepEqual(BRAND_CUSTOMER_IDS, {})
  })

  it("counts no pending approvals in the menu", () => {
    assert.equal(pendingApprovalCount(MARCA, CREATORS, CRM_LISTS), 0)
    assert.equal(pendingApprovalCount(undefined, CREATORS, CRM_LISTS), 0)
    // A real pending creator in a Marca list still counts.
    const lists = [{ organizationId: MARCA, creatorIds: ["c-real"] }]
    assert.equal(pendingApprovalCount(MARCA, [{ id: "c-real", approvalStatus: "pending" }], lists), 1)
  })

  it("offers no creators to invite in the wizard", () => {
    assert.equal(brandCreatorIds(MARCA).size, 0)
  })

  it("sends Discovery to the real search", () => {
    assert.equal(DISCOVERY_HREF, "/discovery/meta")
  })

  it("resets the stored discovery and engagement state once", () => {
    assert.equal(DEMO_RESET_VERSION, 1)
    const initial = { searchesUsed: 0, hiddenIds: [] as string[], events: [] as unknown[] }
    const migrated = dropStoredDemoState()
    assert.deepEqual({ ...initial, ...migrated }, initial)
  })
})
