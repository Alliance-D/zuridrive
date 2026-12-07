-- CreateEnum
CREATE TYPE "ReferralKind" AS ENUM ('RENTER', 'OWNER');

-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('PENDING', 'REWARDED', 'EXPIRED', 'BLOCKED');

-- AlterEnum
ALTER TYPE "AdminActionType" ADD VALUE 'REFERRAL_UPDATED';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'REFERRAL_REWARD';

-- AlterEnum
ALTER TYPE "CreditReason" ADD VALUE 'REFERRAL_WELCOME';
ALTER TYPE "CreditReason" ADD VALUE 'REFERRAL_REWARD';

-- AlterTable
ALTER TABLE "platform_settings" ADD COLUMN     "referralCreditExpiryDays" INTEGER NOT NULL DEFAULT 90,
ADD COLUMN     "referralMaxPerMonth" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "referralOwnerFreeMonths" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "referralQualifyDays" INTEGER NOT NULL DEFAULT 90,
ADD COLUMN     "referralRewardAmount" INTEGER NOT NULL DEFAULT 3000,
ADD COLUMN     "referralWelcomeAmount" INTEGER NOT NULL DEFAULT 2000,
ADD COLUMN     "referralsEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "referralCode" TEXT;

-- CreateTable
CREATE TABLE "referrals" (
    "id" TEXT NOT NULL,
    "referrerId" TEXT NOT NULL,
    "refereeId" TEXT NOT NULL,
    "kind" "ReferralKind" NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'PENDING',
    "blockedReason" TEXT,
    "welcomeCreditId" TEXT,
    "rewardCreditId" TEXT,
    "rewardSubscriptionId" TEXT,
    "rewardMonths" INTEGER,
    "qualifyingBookingId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "rewardedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "referrals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "referrals_refereeId_key" ON "referrals"("refereeId");

-- CreateIndex
CREATE UNIQUE INDEX "referrals_welcomeCreditId_key" ON "referrals"("welcomeCreditId");

-- CreateIndex
CREATE UNIQUE INDEX "referrals_rewardCreditId_key" ON "referrals"("rewardCreditId");

-- CreateIndex
CREATE UNIQUE INDEX "referrals_qualifyingBookingId_key" ON "referrals"("qualifyingBookingId");

-- CreateIndex
CREATE INDEX "referrals_referrerId_status_idx" ON "referrals"("referrerId", "status");

-- CreateIndex
CREATE INDEX "referrals_status_expiresAt_idx" ON "referrals"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "users_referralCode_key" ON "users"("referralCode");

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_refereeId_fkey" FOREIGN KEY ("refereeId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_welcomeCreditId_fkey" FOREIGN KEY ("welcomeCreditId") REFERENCES "renter_credits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_rewardCreditId_fkey" FOREIGN KEY ("rewardCreditId") REFERENCES "renter_credits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

