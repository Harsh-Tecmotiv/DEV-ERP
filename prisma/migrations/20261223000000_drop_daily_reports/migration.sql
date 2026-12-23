-- DropForeignKey
ALTER TABLE "DailyReport" DROP CONSTRAINT "DailyReport_projectId_fkey";

-- DropForeignKey
ALTER TABLE "DailyReport" DROP CONSTRAINT "DailyReport_reviewedById_fkey";

-- DropForeignKey
ALTER TABLE "DailyReport" DROP CONSTRAINT "DailyReport_subtaskId_fkey";

-- DropForeignKey
ALTER TABLE "DailyReport" DROP CONSTRAINT "DailyReport_taskId_fkey";

-- DropForeignKey
ALTER TABLE "DailyReport" DROP CONSTRAINT "DailyReport_userId_fkey";

-- DropForeignKey
ALTER TABLE "ReportReview" DROP CONSTRAINT "ReportReview_dailyReportId_fkey";

-- DropForeignKey
ALTER TABLE "ReportReview" DROP CONSTRAINT "ReportReview_reviewerId_fkey";

-- DropTable
DROP TABLE "DailyReport";

-- DropTable
DROP TABLE "ReportReview";

-- DropEnum
DROP TYPE "DailyReportStatus";


-- Leftovers of the removed daily report feature
DELETE FROM "Notification" WHERE "category" = 'REPORT';
DELETE FROM "SystemSetting" WHERE "key" IN ('reporting.requireDailyReport', 'reporting.reviewSlaHours');
