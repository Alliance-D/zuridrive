-- CreateEnum
CREATE TYPE "OwnerTier" AS ENUM ('NONE', 'RISING', 'TOP');

-- AlterEnum
ALTER TYPE "AdminActionType" ADD VALUE 'OWNER_ACCOUNT_CREATED';

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "requestExpiredAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "car_owner_profiles" ADD COLUMN     "freePlanChosenAt" TIMESTAMP(3),
ADD COLUMN     "perkFeaturedUntil" TIMESTAMP(3),
ADD COLUMN     "rankScore" DOUBLE PRECISION,
ADD COLUMN     "score" DOUBLE PRECISION,
ADD COLUMN     "scoreBreakdown" JSONB,
ADD COLUMN     "scoreUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "tier" "OwnerTier" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "tierUpdatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "platform_settings" ADD COLUMN     "rankBySearchScore" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "topOwnerFeaturedDays" INTEGER NOT NULL DEFAULT 3;

-- AlterTable
ALTER TABLE "promotions" ADD COLUMN     "topOwnersFirstUntil" TIMESTAMP(3);


-- Requests that already lapsed without an answer. The expiry job wrote this
-- reason and no response time, so they can be marked for the owner score.
UPDATE "bookings"
SET "requestExpiredAt" = "cancelledAt"
WHERE "status" = 'CANCELLED'
  AND "ownerConfirmedAt" IS NULL
  AND "ownerRejectedAt" IS NULL
  AND "cancellationReason" LIKE 'The owner did not answer%';

-- Owners already listing without ever subscribing are on the free plan in
-- practice, so their setup checklist counts the plan step as done.
UPDATE "car_owner_profiles" p
SET "freePlanChosenAt" = NOW()
WHERE NOT EXISTS (SELECT 1 FROM "owner_subscriptions" s WHERE s."ownerId" = p."id")
  AND EXISTS (SELECT 1 FROM "cars" c WHERE c."ownerId" = p."id");
