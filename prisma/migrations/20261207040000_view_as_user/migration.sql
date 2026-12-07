-- CreateEnum
CREATE TYPE "ViewAsMode" AS ENUM ('VIEW', 'ACT');

-- AlterEnum
ALTER TYPE "AdminActionType" ADD VALUE 'USER_VIEW_AS_STARTED';
ALTER TYPE "AdminActionType" ADD VALUE 'USER_VIEW_AS_ACTING';
ALTER TYPE "AdminActionType" ADD VALUE 'USER_VIEW_AS_ENDED';

-- AlterEnum
ALTER TYPE "AdminRoleModule" ADD VALUE 'VIEW_AS_USER';

-- CreateTable
CREATE TABLE "view_as_sessions" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "mode" "ViewAsMode" NOT NULL DEFAULT 'VIEW',
    "actingReason" TEXT,
    "actingAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,

    CONSTRAINT "view_as_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "view_as_sessions_adminId_endedAt_idx" ON "view_as_sessions"("adminId", "endedAt");

-- CreateIndex
CREATE INDEX "view_as_sessions_targetId_idx" ON "view_as_sessions"("targetId");

-- AddForeignKey
ALTER TABLE "view_as_sessions" ADD CONSTRAINT "view_as_sessions_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "view_as_sessions" ADD CONSTRAINT "view_as_sessions_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

