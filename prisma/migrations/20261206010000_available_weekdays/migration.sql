-- Days of the week a car can be booked (bitmask, bit 0 = Sunday). 127 = every day.
ALTER TABLE "cars" ADD COLUMN "availableWeekdays" INTEGER NOT NULL DEFAULT 127;
