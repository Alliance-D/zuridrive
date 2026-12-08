-- AlterEnum
ALTER TYPE "AdminActionType" ADD VALUE 'SITE_CONTENT_UPDATED';

-- AlterTable
ALTER TABLE "platform_settings" ADD COLUMN     "homeFaq" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "homeSectionOrder" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "homeSectionsHidden" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "site_texts" (
    "key" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_texts_pkey" PRIMARY KEY ("key","locale")
);

