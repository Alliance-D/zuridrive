-- Featured cars: the admin's pick, its order, and the featuring settings.
ALTER TABLE "cars" ADD COLUMN "featuredByAdmin" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "cars" ADD COLUMN "featuredRank" INTEGER;

-- Cars featured until now were all picked by an admin.
UPDATE "cars" SET "featuredByAdmin" = true WHERE "isFeatured" = true;

ALTER TABLE "platform_settings" ADD COLUMN "featuredInSearch" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "platform_settings" ADD COLUMN "featuredHomeRow" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "platform_settings" ADD COLUMN "featuredFromPlans" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "platform_settings" ADD COLUMN "featuredMax" INTEGER NOT NULL DEFAULT 8;
