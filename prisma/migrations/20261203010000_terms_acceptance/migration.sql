-- Which version of the terms someone agreed to, and when (lib/legal.ts).
ALTER TABLE "users" ADD COLUMN "termsVersion" TEXT;
ALTER TABLE "users" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);

-- The terms in force on the day a booking was made.
ALTER TABLE "bookings" ADD COLUMN "termsVersion" TEXT;
