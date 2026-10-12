-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CampaignSource" AS ENUM ('LLM', 'TEMPLATE', 'FIXTURE');

-- CreateEnum
CREATE TYPE "GenerationStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "Biome" AS ENUM ('MEADOW', 'FOREST', 'MOUNTAIN', 'COAST', 'RUINS', 'CITADEL');

-- CreateEnum
CREATE TYPE "QuestDifficulty" AS ENUM ('TRIVIAL', 'EASY', 'STANDARD', 'HARD', 'BOSS');

-- CreateEnum
CREATE TYPE "QuestKind" AS ENUM ('STANDARD', 'BOSS');

-- CreateEnum
CREATE TYPE "QuestProgressStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "XpTarget" AS ENUM ('CHARACTER', 'SKILL');

-- CreateEnum
CREATE TYPE "XpReason" AS ENUM ('QUEST_COMPLETED', 'BOSS_DEFEATED', 'CHAIN_COMPLETED', 'REGION_CLEARED', 'CAMPAIGN_CLEARED', 'CORRECTION');

-- CreateEnum
CREATE TYPE "SkillRank" AS ENUM ('NOVICE', 'APPRENTICE', 'ADEPT', 'EXPERT', 'MASTER');

-- CreateEnum
CREATE TYPE "TrophyKind" AS ENUM ('TITLE', 'BADGE', 'SPRITE', 'PALETTE');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "email" TEXT,
    "emailVerified" TIMESTAMP(3),
    "image" TEXT,
    "passwordHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "Character" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "spriteKey" TEXT NOT NULL DEFAULT 'ninja-green',
    "level" INTEGER NOT NULL DEFAULT 1,
    "totalXp" INTEGER NOT NULL DEFAULT 0,
    "hubTileX" INTEGER NOT NULL DEFAULT 20,
    "hubTileY" INTEGER NOT NULL DEFAULT 18,
    "trackedQuestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Character_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignGeneration" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "goalText" TEXT NOT NULL,
    "status" "GenerationStatus" NOT NULL DEFAULT 'PENDING',
    "source" "CampaignSource",
    "model" TEXT,
    "rawOutput" JSONB,
    "diagnostics" JSONB,
    "campaignId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "CampaignGeneration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "premise" TEXT NOT NULL,
    "goalText" TEXT NOT NULL,
    "goalRestatement" TEXT NOT NULL,
    "status" "CampaignStatus" NOT NULL DEFAULT 'ACTIVE',
    "source" "CampaignSource" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Region" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "biome" "Biome" NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "gridX" INTEGER NOT NULL,
    "gridY" INTEGER NOT NULL,
    "mapKey" TEXT NOT NULL,

    CONSTRAINT "Region_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestChain" (
    "id" TEXT NOT NULL,
    "regionId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "premise" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,

    CONSTRAINT "QuestChain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quest" (
    "id" TEXT NOT NULL,
    "chainId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "flavorText" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "acceptanceCriteria" TEXT[],
    "difficulty" "QuestDifficulty" NOT NULL,
    "kind" "QuestKind" NOT NULL DEFAULT 'STANDARD',
    "xpReward" INTEGER NOT NULL,
    "topoRank" INTEGER NOT NULL,
    "gridX" INTEGER NOT NULL,
    "gridY" INTEGER NOT NULL,
    "estimatedMinutes" INTEGER NOT NULL,
    "orderIndex" INTEGER NOT NULL,

    CONSTRAINT "Quest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrereqGroup" (
    "id" TEXT NOT NULL,
    "questId" TEXT NOT NULL,
    "requireCount" INTEGER NOT NULL DEFAULT 1,
    "label" TEXT,

    CONSTRAINT "PrereqGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestPrereqEdge" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "requiresQuestId" TEXT,
    "requiresSkillId" TEXT,
    "requiresRank" "SkillRank",

    CONSTRAINT "QuestPrereqEdge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Skill" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,
    "gridX" INTEGER NOT NULL,
    "gridY" INTEGER NOT NULL,

    CONSTRAINT "Skill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillPrereqEdge" (
    "id" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "requiresSkillId" TEXT NOT NULL,

    CONSTRAINT "SkillPrereqEdge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestSkill" (
    "questId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,

    CONSTRAINT "QuestSkill_pkey" PRIMARY KEY ("questId","skillId")
);

-- CreateTable
CREATE TABLE "QuestProgress" (
    "id" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "questId" TEXT NOT NULL,
    "status" "QuestProgressStatus" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "abandonedAt" TIMESTAMP(3),
    "note" TEXT,
    "criteriaChecked" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuestProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "XpEntry" (
    "id" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "target" "XpTarget" NOT NULL,
    "skillId" TEXT,
    "amount" INTEGER NOT NULL,
    "reason" "XpReason" NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "XpEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillMastery" (
    "id" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "skillId" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "rank" "SkillRank" NOT NULL DEFAULT 'NOVICE',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkillMastery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Trophy" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" "TrophyKind" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "rarity" TEXT NOT NULL,

    CONSTRAINT "Trophy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CharacterTrophy" (
    "characterId" TEXT NOT NULL,
    "trophyId" TEXT NOT NULL,
    "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "equipped" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CharacterTrophy_pkey" PRIMARY KEY ("characterId","trophyId")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_token_key" ON "VerificationToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_identifier_token_key" ON "VerificationToken"("identifier", "token");

-- CreateIndex
CREATE UNIQUE INDEX "Character_userId_key" ON "Character"("userId");

-- CreateIndex
CREATE INDEX "Character_trackedQuestId_idx" ON "Character"("trackedQuestId");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignGeneration_campaignId_key" ON "CampaignGeneration"("campaignId");

-- CreateIndex
CREATE INDEX "CampaignGeneration_userId_createdAt_idx" ON "CampaignGeneration"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Campaign_characterId_status_idx" ON "Campaign"("characterId", "status");

-- CreateIndex
CREATE INDEX "Region_campaignId_orderIndex_idx" ON "Region"("campaignId", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "Region_campaignId_key_key" ON "Region"("campaignId", "key");

-- CreateIndex
CREATE INDEX "QuestChain_regionId_orderIndex_idx" ON "QuestChain"("regionId", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "QuestChain_regionId_key_key" ON "QuestChain"("regionId", "key");

-- CreateIndex
CREATE INDEX "Quest_chainId_orderIndex_idx" ON "Quest"("chainId", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "Quest_chainId_key_key" ON "Quest"("chainId", "key");

-- CreateIndex
CREATE INDEX "PrereqGroup_questId_idx" ON "PrereqGroup"("questId");

-- CreateIndex
CREATE INDEX "QuestPrereqEdge_requiresQuestId_idx" ON "QuestPrereqEdge"("requiresQuestId");

-- CreateIndex
CREATE INDEX "QuestPrereqEdge_requiresSkillId_idx" ON "QuestPrereqEdge"("requiresSkillId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestPrereqEdge_groupId_requiresQuestId_key" ON "QuestPrereqEdge"("groupId", "requiresQuestId");

-- CreateIndex
CREATE UNIQUE INDEX "Skill_campaignId_key_key" ON "Skill"("campaignId", "key");

-- CreateIndex
CREATE INDEX "SkillPrereqEdge_requiresSkillId_idx" ON "SkillPrereqEdge"("requiresSkillId");

-- CreateIndex
CREATE UNIQUE INDEX "SkillPrereqEdge_skillId_requiresSkillId_key" ON "SkillPrereqEdge"("skillId", "requiresSkillId");

-- CreateIndex
CREATE INDEX "QuestSkill_skillId_idx" ON "QuestSkill"("skillId");

-- CreateIndex
CREATE INDEX "QuestProgress_characterId_status_idx" ON "QuestProgress"("characterId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "QuestProgress_characterId_questId_key" ON "QuestProgress"("characterId", "questId");

-- CreateIndex
CREATE INDEX "XpEntry_characterId_createdAt_idx" ON "XpEntry"("characterId", "createdAt");

-- CreateIndex
CREATE INDEX "XpEntry_characterId_skillId_idx" ON "XpEntry"("characterId", "skillId");

-- CreateIndex
CREATE UNIQUE INDEX "XpEntry_characterId_idempotencyKey_key" ON "XpEntry"("characterId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "SkillMastery_skillId_idx" ON "SkillMastery"("skillId");

-- CreateIndex
CREATE UNIQUE INDEX "SkillMastery_characterId_skillId_key" ON "SkillMastery"("characterId", "skillId");

-- CreateIndex
CREATE UNIQUE INDEX "Trophy_key_key" ON "Trophy"("key");

-- CreateIndex
CREATE INDEX "CharacterTrophy_trophyId_idx" ON "CharacterTrophy"("trophyId");

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Character" ADD CONSTRAINT "Character_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Character" ADD CONSTRAINT "Character_trackedQuestId_fkey" FOREIGN KEY ("trackedQuestId") REFERENCES "Quest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignGeneration" ADD CONSTRAINT "CampaignGeneration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignGeneration" ADD CONSTRAINT "CampaignGeneration_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Region" ADD CONSTRAINT "Region_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestChain" ADD CONSTRAINT "QuestChain_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quest" ADD CONSTRAINT "Quest_chainId_fkey" FOREIGN KEY ("chainId") REFERENCES "QuestChain"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrereqGroup" ADD CONSTRAINT "PrereqGroup_questId_fkey" FOREIGN KEY ("questId") REFERENCES "Quest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestPrereqEdge" ADD CONSTRAINT "QuestPrereqEdge_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PrereqGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestPrereqEdge" ADD CONSTRAINT "QuestPrereqEdge_requiresQuestId_fkey" FOREIGN KEY ("requiresQuestId") REFERENCES "Quest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestPrereqEdge" ADD CONSTRAINT "QuestPrereqEdge_requiresSkillId_fkey" FOREIGN KEY ("requiresSkillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Skill" ADD CONSTRAINT "Skill_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillPrereqEdge" ADD CONSTRAINT "SkillPrereqEdge_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillPrereqEdge" ADD CONSTRAINT "SkillPrereqEdge_requiresSkillId_fkey" FOREIGN KEY ("requiresSkillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestSkill" ADD CONSTRAINT "QuestSkill_questId_fkey" FOREIGN KEY ("questId") REFERENCES "Quest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestSkill" ADD CONSTRAINT "QuestSkill_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestProgress" ADD CONSTRAINT "QuestProgress_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestProgress" ADD CONSTRAINT "QuestProgress_questId_fkey" FOREIGN KEY ("questId") REFERENCES "Quest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "XpEntry" ADD CONSTRAINT "XpEntry_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "XpEntry" ADD CONSTRAINT "XpEntry_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillMastery" ADD CONSTRAINT "SkillMastery_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillMastery" ADD CONSTRAINT "SkillMastery_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CharacterTrophy" ADD CONSTRAINT "CharacterTrophy_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CharacterTrophy" ADD CONSTRAINT "CharacterTrophy_trophyId_fkey" FOREIGN KEY ("trophyId") REFERENCES "Trophy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- Hand-written invariants Prisma cannot express.
-- Edited into this migration deliberately; see docs/PLAN.md (INV-CAMPAIGN-1).
-- A later `prisma migrate dev` may try to DROP the partial index because Prisma
-- does not know about it — review every generated migration and remove that.
-- ============================================================================

-- INV-CAMPAIGN-1: at most one ACTIVE campaign per character.
CREATE UNIQUE INDEX "campaign_one_active_per_character"
  ON "Campaign" ("characterId") WHERE "status" = 'ACTIVE';

-- Impossible progress states cannot exist at rest.
ALTER TABLE "QuestProgress" ADD CONSTRAINT "qp_completed_at_iff_completed"
  CHECK (("status" = 'COMPLETED') = ("completedAt" IS NOT NULL));
ALTER TABLE "QuestProgress" ADD CONSTRAINT "qp_abandoned_at_iff_abandoned"
  CHECK (("status" = 'ABANDONED') = ("abandonedAt" IS NOT NULL));

-- The ledger stays auditable: a SKILL row names a skill, a CHARACTER row never does.
ALTER TABLE "XpEntry" ADD CONSTRAINT "xp_skill_iff_skill_target"
  CHECK (("target" = 'SKILL') = ("skillId" IS NOT NULL));
-- Append-only means corrections, not edits: only a CORRECTION may be negative.
ALTER TABLE "XpEntry" ADD CONSTRAINT "xp_nonneg_unless_correction"
  CHECK ("amount" >= 0 OR "reason" = 'CORRECTION');

-- A prerequisite edge requires a quest XOR a skill rank, never both or neither.
ALTER TABLE "QuestPrereqEdge" ADD CONSTRAINT "edge_quest_xor_skill"
  CHECK (
    ("requiresQuestId" IS NOT NULL AND "requiresSkillId" IS NULL AND "requiresRank" IS NULL)
    OR ("requiresQuestId" IS NULL AND "requiresSkillId" IS NOT NULL AND "requiresRank" IS NOT NULL)
  );

ALTER TABLE "PrereqGroup" ADD CONSTRAINT "prereq_group_require_count_non_negative"
  CHECK ("requireCount" >= 0);

-- Hub position sanity. The real map bounds are validated in the application so
-- the schema is not coupled to one map's dimensions.
ALTER TABLE "Character" ADD CONSTRAINT "character_hub_position_sane"
  CHECK ("hubTileX" >= 0 AND "hubTileX" < 1024 AND "hubTileY" >= 0 AND "hubTileY" < 1024);

-- Projections can never go backwards past their floor.
ALTER TABLE "Character" ADD CONSTRAINT "character_totals_non_negative"
  CHECK ("totalXp" >= 0 AND "level" >= 1);
ALTER TABLE "SkillMastery" ADD CONSTRAINT "mastery_xp_non_negative"
  CHECK ("xp" >= 0);
