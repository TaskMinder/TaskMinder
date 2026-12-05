-- CreateEnum
CREATE TYPE "DemoItemType" AS ENUM ('homework', 'event');

-- CreateTable
CREATE TABLE "demoItem" (
    "itemType" "DemoItemType" NOT NULL,
    "itemId" INTEGER NOT NULL,
    "classId" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "savedAt" BIGINT NOT NULL,

    CONSTRAINT "demoItem_pkey" PRIMARY KEY ("itemType","itemId")
);

-- AlterTable
ALTER TABLE "class" ADD COLUMN "demoSavedAt" BIGINT;

-- AddForeignKey
ALTER TABLE "demoItem" ADD CONSTRAINT "demoItem_classId_fkey" FOREIGN KEY ("classId") REFERENCES "class"("classId") ON DELETE CASCADE ON UPDATE NO ACTION;
