-- AlterTable
ALTER TABLE "car_owner_profiles" ADD COLUMN     "agreementClauses" TEXT,
ADD COLUMN     "agreementEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "agreementPdfName" TEXT,
ADD COLUMN     "agreementPdfUrl" TEXT,
ADD COLUMN     "agreementUpdatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "platform_settings" ADD COLUMN     "agreementsEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "booking_agreements" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "templateVersion" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "facts" JSONB NOT NULL,
    "ownerClauses" TEXT,
    "ownerPdfUrl" TEXT,
    "ownerPdfName" TEXT,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedById" TEXT NOT NULL,

    CONSTRAINT "booking_agreements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "booking_agreements_bookingId_key" ON "booking_agreements"("bookingId");

-- AddForeignKey
ALTER TABLE "booking_agreements" ADD CONSTRAINT "booking_agreements_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

