-- AlterEnum
ALTER TYPE "AdminActionType" ADD VALUE 'OWNER_STRIKE_EXCUSED';

-- CreateEnum
CREATE TYPE "CreditReason" AS ENUM ('OWNER_DECLINED', 'OWNER_CANCELLED', 'OWNER_NO_SHOW', 'RENTER_CANCELLED_EARLY', 'ADMIN');

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "feeCreditApplied" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "platform_settings" ADD COLUMN     "creditExpiryDays" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "ownerStrikeLimit" INTEGER NOT NULL DEFAULT 3;

-- CreateTable
CREATE TABLE "renter_credits" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'RWF',
    "reason" "CreditReason" NOT NULL,
    "sourceBookingId" TEXT,
    "note" TEXT,
    "issuedById" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "renter_credits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_uses" (
    "id" TEXT NOT NULL,
    "creditId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "reversedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credit_uses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_strikes" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "excusedAt" TIMESTAMP(3),
    "excusedById" TEXT,
    "excuseNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "owner_strikes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "renter_credits_sourceBookingId_key" ON "renter_credits"("sourceBookingId");

-- CreateIndex
CREATE INDEX "renter_credits_userId_expiresAt_idx" ON "renter_credits"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "credit_uses_bookingId_idx" ON "credit_uses"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "owner_strikes_bookingId_key" ON "owner_strikes"("bookingId");

-- CreateIndex
CREATE INDEX "owner_strikes_ownerId_idx" ON "owner_strikes"("ownerId");

-- AddForeignKey
ALTER TABLE "renter_credits" ADD CONSTRAINT "renter_credits_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renter_credits" ADD CONSTRAINT "renter_credits_sourceBookingId_fkey" FOREIGN KEY ("sourceBookingId") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_uses" ADD CONSTRAINT "credit_uses_creditId_fkey" FOREIGN KEY ("creditId") REFERENCES "renter_credits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_uses" ADD CONSTRAINT "credit_uses_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_strikes" ADD CONSTRAINT "owner_strikes_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "car_owner_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_strikes" ADD CONSTRAINT "owner_strikes_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

