-- Add the WAITER role and let a room have an assigned waiter.
ALTER TYPE "Role" ADD VALUE 'WAITER';

ALTER TABLE "Room" ADD COLUMN "assignedWaiterId" TEXT;
ALTER TABLE "Room" ADD CONSTRAINT "Room_assignedWaiterId_fkey"
  FOREIGN KEY ("assignedWaiterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Room_assignedWaiterId_idx" ON "Room"("assignedWaiterId");
