-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "DifficultyGrade" AS ENUM ('A', 'B', 'C', 'D', 'E');

-- CreateTable
CREATE TABLE "Project" (
    "id" UUID NOT NULL,
    "projectIdentifier" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "ProjectStatus" NOT NULL DEFAULT 'ACTIVE',
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "startDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "ownerId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectMember" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "addedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectMember_pkey" PRIMARY KEY ("id")
);

-- AlterTable: Task (nullable projectId first so existing tasks can be safely backfilled)
ALTER TABLE "Task"
ADD COLUMN "projectId" UUID,
ADD COLUMN "difficultyGrade" "DifficultyGrade",
ADD COLUMN "workloadOverrideAcknowledged" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "workloadOverrideReason" TEXT;

-- Backfill existing orphan tasks into a default "General Operations" project
DO $$
DECLARE
    default_owner_id UUID;
    default_project_id UUID;
    has_tasks BOOLEAN;
BEGIN
    SELECT EXISTS (SELECT 1 FROM "Task" WHERE "projectId" IS NULL) INTO has_tasks;
    IF has_tasks THEN
        SELECT "id" INTO default_owner_id FROM "User" WHERE "role" = 'ADMIN' ORDER BY "createdAt" ASC LIMIT 1;
        IF default_owner_id IS NULL THEN
            SELECT "id" INTO default_owner_id FROM "User" ORDER BY "createdAt" ASC LIMIT 1;
        END IF;

        IF default_owner_id IS NOT NULL THEN
            default_project_id := gen_random_uuid();
            INSERT INTO "Project" (
                "id", "projectIdentifier", "name", "description", "status", "priority",
                "ownerId", "createdById", "createdAt", "updatedAt"
            ) VALUES (
                default_project_id,
                'PRJ-0001',
                'General Operations',
                'Default project created during migration for existing organizational tasks.',
                'ACTIVE',
                'MEDIUM',
                default_owner_id,
                default_owner_id,
                CURRENT_TIMESTAMP,
                CURRENT_TIMESTAMP
            );

            UPDATE "Task" SET "projectId" = default_project_id WHERE "projectId" IS NULL;

            -- Ensure existing task assignees & creators are members of General Operations
            INSERT INTO "ProjectMember" ("id", "projectId", "userId", "role", "addedById", "createdAt")
            SELECT gen_random_uuid(), default_project_id, u.user_id, 'MEMBER', default_owner_id, CURRENT_TIMESTAMP
            FROM (
                SELECT DISTINCT "assigneeId" AS user_id FROM "Task" WHERE "projectId" = default_project_id
                UNION
                SELECT DISTINCT "createdById" AS user_id FROM "Task" WHERE "projectId" = default_project_id
                UNION
                SELECT default_owner_id AS user_id
            ) u
            ON CONFLICT ("projectId", "userId") DO NOTHING;
        END IF;
    END IF;
END $$;

-- Enforce NOT NULL on Task.projectId now that existing rows are backfilled
ALTER TABLE "Task" ALTER COLUMN "projectId" SET NOT NULL;

-- CreateTable
CREATE TABLE "Subtask" (
    "id" UUID NOT NULL,
    "subtaskIdentifier" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "TaskStatus" NOT NULL DEFAULT 'TODO',
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "difficultyGrade" "DifficultyGrade",
    "workloadOverrideAcknowledged" BOOLEAN NOT NULL DEFAULT false,
    "workloadOverrideReason" TEXT,
    "startDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "taskId" UUID NOT NULL,
    "assigneeId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subtask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubtaskAttachment" (
    "id" UUID NOT NULL,
    "fileName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "mimeType" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subtaskId" UUID NOT NULL,
    "uploadedById" UUID NOT NULL,

    CONSTRAINT "SubtaskAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubtaskComment" (
    "id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "subtaskId" UUID NOT NULL,
    "authorId" UUID NOT NULL,

    CONSTRAINT "SubtaskComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubtaskActivity" (
    "id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subtaskId" UUID NOT NULL,
    "actorId" UUID NOT NULL,

    CONSTRAINT "SubtaskActivity_pkey" PRIMARY KEY ("id")
);

-- AlterTable: DailyReport
ALTER TABLE "DailyReport"
ADD COLUMN "projectId" UUID,
ADD COLUMN "taskId" UUID,
ADD COLUMN "subtaskId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "Project_projectIdentifier_key" ON "Project"("projectIdentifier");
CREATE INDEX "Project_status_idx" ON "Project"("status");
CREATE INDEX "Project_ownerId_idx" ON "Project"("ownerId");
CREATE INDEX "Project_createdById_idx" ON "Project"("createdById");
CREATE INDEX "Project_dueDate_idx" ON "Project"("dueDate");

CREATE INDEX "ProjectMember_projectId_idx" ON "ProjectMember"("projectId");
CREATE INDEX "ProjectMember_userId_idx" ON "ProjectMember"("userId");
CREATE UNIQUE INDEX "ProjectMember_projectId_userId_key" ON "ProjectMember"("projectId", "userId");

CREATE INDEX "Task_projectId_idx" ON "Task"("projectId");

CREATE UNIQUE INDEX "Subtask_subtaskIdentifier_key" ON "Subtask"("subtaskIdentifier");
CREATE INDEX "Subtask_taskId_status_idx" ON "Subtask"("taskId", "status");
CREATE INDEX "Subtask_assigneeId_status_idx" ON "Subtask"("assigneeId", "status");
CREATE INDEX "Subtask_dueDate_idx" ON "Subtask"("dueDate");

CREATE INDEX "SubtaskAttachment_subtaskId_idx" ON "SubtaskAttachment"("subtaskId");
CREATE INDEX "SubtaskComment_subtaskId_idx" ON "SubtaskComment"("subtaskId");
CREATE INDEX "SubtaskComment_authorId_idx" ON "SubtaskComment"("authorId");
CREATE INDEX "SubtaskActivity_subtaskId_idx" ON "SubtaskActivity"("subtaskId");
CREATE INDEX "SubtaskActivity_actorId_idx" ON "SubtaskActivity"("actorId");
CREATE INDEX "SubtaskActivity_createdAt_idx" ON "SubtaskActivity"("createdAt");

CREATE INDEX "DailyReport_projectId_idx" ON "DailyReport"("projectId");
CREATE INDEX "DailyReport_taskId_idx" ON "DailyReport"("taskId");
CREATE INDEX "DailyReport_subtaskId_idx" ON "DailyReport"("subtaskId");

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Project" ADD CONSTRAINT "Project_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Task" ADD CONSTRAINT "Task_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Subtask" ADD CONSTRAINT "Subtask_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Subtask" ADD CONSTRAINT "Subtask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Subtask" ADD CONSTRAINT "Subtask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SubtaskAttachment" ADD CONSTRAINT "SubtaskAttachment_subtaskId_fkey" FOREIGN KEY ("subtaskId") REFERENCES "Subtask"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubtaskAttachment" ADD CONSTRAINT "SubtaskAttachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SubtaskComment" ADD CONSTRAINT "SubtaskComment_subtaskId_fkey" FOREIGN KEY ("subtaskId") REFERENCES "Subtask"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubtaskComment" ADD CONSTRAINT "SubtaskComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SubtaskActivity" ADD CONSTRAINT "SubtaskActivity_subtaskId_fkey" FOREIGN KEY ("subtaskId") REFERENCES "Subtask"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubtaskActivity" ADD CONSTRAINT "SubtaskActivity_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DailyReport" ADD CONSTRAINT "DailyReport_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DailyReport" ADD CONSTRAINT "DailyReport_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DailyReport" ADD CONSTRAINT "DailyReport_subtaskId_fkey" FOREIGN KEY ("subtaskId") REFERENCES "Subtask"("id") ON DELETE SET NULL ON UPDATE CASCADE;
