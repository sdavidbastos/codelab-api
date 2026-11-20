CREATE TYPE "ActivityStatus" AS ENUM ('DRAFT', 'OPEN', 'CLOSED');

CREATE TABLE "Activity" (
  "id" UUID NOT NULL,
  "classroomId" UUID NOT NULL,
  "questionVersionId" UUID NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "status" "ActivityStatus" NOT NULL DEFAULT 'DRAFT',
  "openedAt" TIMESTAMPTZ(3),
  "closedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "Activity_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Activity_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "Activity_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "Activity_lifecycle_check" CHECK (
    ("status" = 'DRAFT' AND "openedAt" IS NULL AND "closedAt" IS NULL) OR
    ("status" = 'OPEN' AND "openedAt" IS NOT NULL AND "closedAt" IS NULL) OR
    ("status" = 'CLOSED' AND "openedAt" IS NOT NULL AND "closedAt" IS NOT NULL AND "closedAt" >= "openedAt")
  )
);
CREATE INDEX "Activity_classroomId_status_createdAt_id_idx" ON "Activity"("classroomId", "status", "createdAt", "id");
CREATE INDEX "Activity_questionVersionId_idx" ON "Activity"("questionVersionId");
