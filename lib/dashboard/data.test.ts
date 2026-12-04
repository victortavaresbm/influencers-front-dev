import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { CAMPAIGNS } from "../mock-data/campaigns"
import { CAMPAIGN_METRICS, MONITOR_POSTS, MONTHLY_OVERVIEW, NETWORK_DISTRIBUTION } from "../mock-data/metrics"
import { MAGALU_MONITOR_POSTS } from "../mock-data/magalu-posts"
import { FUNNEL_ANALYTICS } from "../mock-data/funnel-analytics"
import { notificationsForUser } from "../notifications"
import { formatBrlK, formatInteger, formatPercent, formatShort } from "../format"
import type { MockUser } from "../mock-data/users"
import { buildDashboardData } from "./data"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const series = { revenue: "Receita", spend: "Investimento", reach: "Alcance", engagement: "Engajamento", clicks: "Cliques" }

describe("campaign and metrics demo data", () => {
  it("exports no demo campaigns, metrics or monitored posts", () => {
    for (const list of [CAMPAIGNS, CAMPAIGN_METRICS, MONITOR_POSTS, MAGALU_MONITOR_POSTS, MONTHLY_OVERVIEW, NETWORK_DISTRIBUTION, FUNNEL_ANALYTICS]) {
      assert.deepEqual(list, [])
    }
  })

  it("builds the dashboard with no data and dashes for numbers", () => {
    const data = buildDashboardData({
      organizationId: MARCA,
      campaigns: CAMPAIGNS,
      creators: [],
      metrics: CAMPAIGN_METRICS,
      monthly: MONTHLY_OVERVIEW,
      roles: {},
      series,
    })
    assert.deepEqual(data.orgCampaigns, [])
    assert.deepEqual(data.activeCampaigns, [])
    assert.equal(data.activeCampaign, undefined)
    assert.deepEqual(data.ranking, [])
    assert.deepEqual(data.salesRanking, [])
    assert.deepEqual(data.creatorPerformance, [])
    assert.deepEqual(data.monthly, [])
    assert.deepEqual(data.activeSeries, [])
    assert.equal(formatInteger(data.activeCount), "—")
    assert.equal(formatInteger(data.creatorsCount), "—")
    assert.equal(formatBrlK(data.totalSpend), "—")
    assert.equal(formatBrlK(data.totalRevenue), "—")
    assert.equal(formatShort(data.totalReach), "—")
    assert.equal(formatShort(data.totalEngagement), "—")
    assert.equal(formatShort(data.totalClicks), "—")
    assert.equal(formatPercent(data.roi), "—")
  })

  it("lists no notifications", () => {
    const user: MockUser = {
      id: "clerk:u_1",
      email: "conta@example.com",
      password: "",
      role: "brand",
      name: "Conta Teste",
      avatar: "CT",
      organizationId: MARCA,
      organizationName: "Marca Teste",
    }
    assert.deepEqual(notificationsForUser(user, CAMPAIGNS), [])
  })
})
