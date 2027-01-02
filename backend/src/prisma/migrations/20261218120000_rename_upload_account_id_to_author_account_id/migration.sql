-- v2.4.0: uploader of an upload is its author, named like on homework and events
-- RenameColumn (manual: prisma would drop the column and add a new one, losing the uploaders)
ALTER TABLE "upload" RENAME COLUMN "accountId" TO "authorAccountId";

-- RenameForeignKey (manual)
ALTER TABLE "upload" RENAME CONSTRAINT "upload_accountId_fkey" TO "upload_authorAccountId_fkey";

-- CreateIndex
CREATE INDEX "upload_authorAccountId_idx" ON "upload"("authorAccountId");
