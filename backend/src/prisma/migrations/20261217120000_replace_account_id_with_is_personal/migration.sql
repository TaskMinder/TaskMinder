-- v2.4.0: personal homework and events are marked with isPersonal, their owner is the author
-- AlterTable (default only for existing rows, dropped below)
ALTER TABLE "event" ADD COLUMN     "isPersonal" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable (default only for existing rows, dropped below)
ALTER TABLE "homework" ADD COLUMN     "isPersonal" BOOLEAN NOT NULL DEFAULT false;

-- Data (manual): owner becomes author; authorAccountId is null on rows from before v2.4.0
UPDATE "event" SET "isPersonal" = true, "authorAccountId" = "accountId" WHERE "accountId" IS NOT NULL;

-- Data (manual): owner becomes author; authorAccountId is null on rows from before v2.4.0
UPDATE "homework" SET "isPersonal" = true, "authorAccountId" = "accountId" WHERE "accountId" IS NOT NULL;

-- AlterTable
ALTER TABLE "event" ALTER COLUMN "isPersonal" DROP DEFAULT;

-- AlterTable
ALTER TABLE "homework" ALTER COLUMN "isPersonal" DROP DEFAULT;

-- DropForeignKey
ALTER TABLE "event" DROP CONSTRAINT "event_accountId_fkey";

-- DropForeignKey
ALTER TABLE "homework" DROP CONSTRAINT "homework_accountId_fkey";

-- DropIndex
DROP INDEX "event_classId_accountId_idx";

-- DropIndex
DROP INDEX "homework_classId_accountId_idx";

-- AlterTable
ALTER TABLE "event" DROP COLUMN "accountId";

-- AlterTable
ALTER TABLE "homework" DROP COLUMN "accountId";

-- CreateIndex
CREATE INDEX "event_classId_isPersonal_authorAccountId_idx" ON "event"("classId", "isPersonal", "authorAccountId");

-- CreateIndex
CREATE INDEX "homework_classId_isPersonal_authorAccountId_idx" ON "homework"("classId", "isPersonal", "authorAccountId");

-- AddCheckConstraint (manual: check constraints are not expressible in schema.prisma)
-- a personal item always has an owner: deleting its account (SET NULL) fails until the item is deleted
ALTER TABLE "event" ADD CONSTRAINT "event_personal_has_author_check" CHECK (NOT "isPersonal" OR "authorAccountId" IS NOT NULL);

-- AddCheckConstraint (manual: check constraints are not expressible in schema.prisma)
-- a personal item always has an owner: deleting its account (SET NULL) fails until the item is deleted
ALTER TABLE "homework" ADD CONSTRAINT "homework_personal_has_author_check" CHECK (NOT "isPersonal" OR "authorAccountId" IS NOT NULL);
