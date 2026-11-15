ALTER TABLE "Question"
  ADD COLUMN "cpuTimeLimitSeconds" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN "wallTimeLimitSeconds" INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN "memoryLimitKb" INTEGER NOT NULL DEFAULT 128000,
  ADD COLUMN "latestVersionNumber" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "Question_execution_limits" CHECK (
    "cpuTimeLimitSeconds" BETWEEN 1 AND 2 AND "wallTimeLimitSeconds" BETWEEN "cpuTimeLimitSeconds" AND 5 AND "memoryLimitKb" BETWEEN 16384 AND 128000),
  ADD CONSTRAINT "Question_latest_version_positive" CHECK ("latestVersionNumber" >= 0);

CREATE TABLE "QuestionVersion" (
  "id" UUID NOT NULL,
  "questionId" UUID NOT NULL,
  "number" INTEGER NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "statement" TEXT NOT NULL,
  "learningObjective" TEXT NOT NULL,
  "inputDescription" TEXT NOT NULL,
  "outputDescription" TEXT NOT NULL,
  "constraints" TEXT NOT NULL,
  "starterCode" TEXT NOT NULL,
  "language" VARCHAR(20) NOT NULL,
  "cpuTimeLimitSeconds" INTEGER NOT NULL,
  "wallTimeLimitSeconds" INTEGER NOT NULL,
  "memoryLimitKb" INTEGER NOT NULL,
  "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "QuestionVersion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "QuestionVersion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "QuestionVersion_number_positive" CHECK ("number" > 0),
  CONSTRAINT "QuestionVersion_language_supported" CHECK ("language" = 'python3'),
  CONSTRAINT "QuestionVersion_execution_limits" CHECK (
    "cpuTimeLimitSeconds" BETWEEN 1 AND 2 AND "wallTimeLimitSeconds" BETWEEN "cpuTimeLimitSeconds" AND 5 AND "memoryLimitKb" BETWEEN 16384 AND 128000)
);
CREATE UNIQUE INDEX "QuestionVersion_questionId_number_key" ON "QuestionVersion"("questionId", "number");

CREATE TABLE "QuestionVersionTestCase" (
  "id" UUID NOT NULL,
  "questionVersionId" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "stdin" TEXT NOT NULL,
  "expectedOutput" TEXT NOT NULL,
  "explanation" TEXT NOT NULL,
  CONSTRAINT "QuestionVersionTestCase_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "QuestionVersionTestCase_questionVersionId_fkey" FOREIGN KEY ("questionVersionId") REFERENCES "QuestionVersion"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "QuestionVersionTestCase_position" CHECK ("position" BETWEEN 1 AND 20)
);
CREATE UNIQUE INDEX "QuestionVersionTestCase_questionVersionId_position_key" ON "QuestionVersionTestCase"("questionVersionId", "position");

-- Preserve published Q01 content as version 1, including records without an author.
INSERT INTO "QuestionVersion" (
  "id", "questionId", "number", "title", "statement", "learningObjective", "inputDescription", "outputDescription",
  "constraints", "starterCode", "language", "cpuTimeLimitSeconds", "wallTimeLimitSeconds", "memoryLimitKb", "publishedAt"
)
SELECT gen_random_uuid(), "id", 1, "title", "statement", "learningObjective", "inputDescription", "outputDescription",
  "constraints", "starterCode", "language", "cpuTimeLimitSeconds", "wallTimeLimitSeconds", "memoryLimitKb", "publishedAt"
FROM "Question" WHERE "status" = 'PUBLISHED';
INSERT INTO "QuestionVersionTestCase" ("id", "questionVersionId", "position", "stdin", "expectedOutput", "explanation")
SELECT gen_random_uuid(), v."id", c."position", c."stdin", c."expectedOutput", c."explanation"
FROM "QuestionTestCase" c JOIN "QuestionVersion" v ON v."questionId" = c."questionId" AND v."number" = 1;
UPDATE "Question" SET "latestVersionNumber" = 1 WHERE "status" = 'PUBLISHED';
