-- How many hours before pickup a booking request must arrive. 0 = none.
ALTER TABLE "cars" ADD COLUMN "minNoticeHours" INTEGER NOT NULL DEFAULT 0;
