-- AlterEnum
ALTER TYPE "AdminActionType" ADD VALUE 'USER_PASSWORD_RESET';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pendingPhone" TEXT;

-- AlterTable
ALTER TABLE "platform_settings" ALTER COLUMN "ownerConfirmWindowHours" SET DEFAULT 5;

-- Unanswered requests now expire instead of confirming themselves, and the
-- agreed window is 5 hours. A row still on the old default moves with it; a
-- value an admin chose on purpose is left alone.
UPDATE "platform_settings" SET "ownerConfirmWindowHours" = 5 WHERE "ownerConfirmWindowHours" = 2;
