CREATE TYPE "QuestionStatus" AS ENUM ('DRAFT', 'PUBLISHED');
CREATE TABLE "Question" (
    "id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "statement" TEXT NOT NULL,
    "learningObjective" TEXT NOT NULL DEFAULT '',
    "inputDescription" TEXT NOT NULL DEFAULT '',
    "outputDescription" TEXT NOT NULL DEFAULT '',
    "constraints" TEXT NOT NULL DEFAULT '',
    "starterCode" TEXT NOT NULL DEFAULT '',
    "language" VARCHAR(20) NOT NULL DEFAULT 'python3',
    "status" "QuestionStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "Question_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Question_language_supported" CHECK ("language" = 'python3'),
    CONSTRAINT "Question_publication_date" CHECK (("status" = 'DRAFT' AND "publishedAt" IS NULL) OR ("status" = 'PUBLISHED' AND "publishedAt" IS NOT NULL))
);
CREATE TABLE "QuestionTestCase" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "stdin" TEXT NOT NULL,
    "expectedOutput" TEXT NOT NULL,
    "explanation" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "QuestionTestCase_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "QuestionTestCase_position" CHECK ("position" BETWEEN 1 AND 20),
    CONSTRAINT "QuestionTestCase_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "Question_status_createdAt_idx" ON "Question"("status", "createdAt");
CREATE UNIQUE INDEX "QuestionTestCase_questionId_position_key" ON "QuestionTestCase"("questionId", "position");
