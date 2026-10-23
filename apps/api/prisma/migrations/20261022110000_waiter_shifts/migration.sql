-- Waiter shifts: each waiter works MORNING or NIGHT, and each room has a
-- morning waiter and a night waiter. Existing room assignments become the
-- morning assignment.
CREATE TYPE "Shift" AS ENUM ('MORNING', 'NIGHT');

ALTER TABLE "User" ADD COLUMN "shift" "Shift";

ALTER TABLE "Room" ADD COLUMN "morningWaiterId" TEXT;
ALTER TABLE "Room" ADD COLUMN "nightWaiterId" TEXT;
UPDATE "Room" SET "morningWaiterId" = "assignedWaiterId" WHERE "assignedWaiterId" IS NOT NULL;

ALTER TABLE "Room" ADD CONSTRAINT "Room_morningWaiterId_fkey"
  FOREIGN KEY ("morningWaiterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Room" ADD CONSTRAINT "Room_nightWaiterId_fkey"
  FOREIGN KEY ("nightWaiterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Room_morningWaiterId_idx" ON "Room"("morningWaiterId");
CREATE INDEX "Room_nightWaiterId_idx" ON "Room"("nightWaiterId");

ALTER TABLE "Room" DROP CONSTRAINT "Room_assignedWaiterId_fkey";
DROP INDEX "Room_assignedWaiterId_idx";
ALTER TABLE "Room" DROP COLUMN "assignedWaiterId";
