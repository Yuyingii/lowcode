/*
  Warnings:

  - The `status` column on the `PublishTask` table would be dropped and recreated. This will lead to data loss if there is data in the column.

*/
-- CreateEnum
CREATE TYPE "PublishStatus" AS ENUM ('pending', 'building', 'uploaded', 'published', 'failed');

-- AlterTable
ALTER TABLE "Page" ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "publishedVersion" INTEGER;

-- AlterTable
ALTER TABLE "PublishTask" DROP COLUMN "status",
ADD COLUMN     "status" "PublishStatus" NOT NULL DEFAULT 'pending';
