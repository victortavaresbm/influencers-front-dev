"use client"
import { use } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { OwnCampaignRanking } from "@/components/creator/own-ranking"
import { TopBar } from "@/components/layout/top-bar"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/lib/i18n"

// The Ranking by the own participation: it opens for a Campaign that ended or
// whose Vínculo ended, where the Campaign detail would not.
export default function CreatorParticipationRankingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { t } = useI18n()
  return (
    <div className="flex flex-1 flex-col">
      <TopBar
        title={t("creatorCampaigns.ranking.title")}
        leading={
          <Link href="/creator/campaigns">
            <Button variant="outline" size="sm" className="gap-1.5">
              <ArrowLeft size={14} /> {t("creatorCampaigns.ranking.back")}
            </Button>
          </Link>
        }
      />
      <div className="mx-auto w-full max-w-3xl p-6">
        <OwnCampaignRanking participationId={id} showHidden />
      </div>
    </div>
  )
}
