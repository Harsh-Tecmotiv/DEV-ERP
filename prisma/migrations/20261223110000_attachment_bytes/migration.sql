-- Old rows only pointed at paths that never held a file
DELETE FROM "TaskAttachment";
ALTER TABLE "TaskAttachment" DROP COLUMN "filePath", ADD COLUMN "data" BYTEA NOT NULL;
DROP TABLE "SubtaskAttachment";
