-- CreateEnum
CREATE TYPE "CaseExecutionState" AS ENUM ('PREPARED', 'DISPATCHING', 'QUEUED', 'RUNNING', 'COMPLETED', 'DISPATCH_UNCERTAIN', 'REJECTED', 'ERROR');

-- CreateTable
CREATE TABLE "Attempt" (
    "id" UUID NOT NULL,
    "activityId" UUID NOT NULL,
    "classroomId" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "enrollmentId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationRun" (
    "id" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvaluationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaseResult" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "questionVersionId" UUID NOT NULL,
    "testCaseId" UUID NOT NULL,
    "state" "CaseExecutionState" NOT NULL DEFAULT 'PREPARED',
    "judgeToken" UUID,
    "result" JSONB,
    "errorCode" VARCHAR(40),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CaseResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Attempt_activityId_studentId_createdAt_id_idx" ON "Attempt"("activityId", "studentId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Attempt_enrollmentId_classroomId_studentId_idx" ON "Attempt"("enrollmentId", "classroomId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_studentId_activityId_requestId_key" ON "Attempt"("studentId", "activityId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_id_questionVersionId_key" ON "Attempt"("id", "questionVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluationRun_attemptId_number_key" ON "EvaluationRun"("attemptId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluationRun_id_questionVersionId_key" ON "EvaluationRun"("id", "questionVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "CaseResult_judgeToken_key" ON "CaseResult"("judgeToken");

-- CreateIndex
CREATE INDEX "CaseResult_testCaseId_questionVersionId_idx" ON "CaseResult"("testCaseId", "questionVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "CaseResult_runId_testCaseId_key" ON "CaseResult"("runId", "testCaseId");

-- CreateIndex
CREATE UNIQUE INDEX "Enrollment_id_classroomId_studentId_key" ON "Enrollment"("id", "classroomId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionVersionTestCase_id_questionVersionId_key" ON "QuestionVersionTestCase"("id", "questionVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "Activity_id_classroomId_questionVersionId_key" ON "Activity"("id", "classroomId", "questionVersionId");

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_activityId_classroomId_questionVersionId_fkey" FOREIGN KEY ("activityId", "classroomId", "questionVersionId") REFERENCES "Activity"("id", "classroomId", "questionVersionId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_enrollmentId_classroomId_studentId_fkey" FOREIGN KEY ("enrollmentId", "classroomId", "studentId") REFERENCES "Enrollment"("id", "classroomId", "studentId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "EvaluationRun" ADD CONSTRAINT "EvaluationRun_attemptId_questionVersionId_fkey" FOREIGN KEY ("attemptId", "questionVersionId") REFERENCES "Attempt"("id", "questionVersionId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "CaseResult" ADD CONSTRAINT "CaseResult_runId_questionVersionId_fkey" FOREIGN KEY ("runId", "questionVersionId") REFERENCES "EvaluationRun"("id", "questionVersionId") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "CaseResult" ADD CONSTRAINT "CaseResult_testCaseId_questionVersionId_fkey" FOREIGN KEY ("testCaseId", "questionVersionId") REFERENCES "QuestionVersionTestCase"("id", "questionVersionId") ON DELETE RESTRICT ON UPDATE NO ACTION;


-- Runtime-safe source text, positive run numbers and valid technical envelopes.
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_source_check"
  CHECK (char_length("sourceCode") BETWEEN 1 AND 20000 AND "sourceCode" ~ '[^[:space:]]');
ALTER TABLE "EvaluationRun" ADD CONSTRAINT "EvaluationRun_number_check" CHECK ("number" > 0);
ALTER TABLE "CaseResult" ADD CONSTRAINT "CaseResult_state_check" CHECK (
  ("state" IN ('PREPARED', 'DISPATCHING', 'DISPATCH_UNCERTAIN', 'REJECTED') AND "judgeToken" IS NULL AND "result" IS NULL) OR
  ("state" IN ('QUEUED', 'RUNNING') AND "judgeToken" IS NOT NULL AND "result" IS NULL) OR
  ("state" = 'COMPLETED' AND "judgeToken" IS NOT NULL AND "result" IS NOT NULL AND jsonb_typeof("result") = 'object') OR
  ("state" = 'ERROR' AND "result" IS NULL)
);

-- Result updates cannot rewrite the accepted code or move a case to another run.
CREATE FUNCTION b11_immutable_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Immutable educational record' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "Attempt_immutable" BEFORE UPDATE ON "Attempt"
  FOR EACH ROW EXECUTE FUNCTION b11_immutable_record();
CREATE TRIGGER "EvaluationRun_immutable" BEFORE UPDATE ON "EvaluationRun"
  FOR EACH ROW EXECUTE FUNCTION b11_immutable_record();
CREATE FUNCTION b11_case_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."id", NEW."runId", NEW."questionVersionId", NEW."testCaseId", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."runId", OLD."questionVersionId", OLD."testCaseId", OLD."createdAt") THEN
    RAISE EXCEPTION 'Immutable case identity' USING ERRCODE = '23514';
  END IF;
  IF OLD."judgeToken" IS NOT NULL AND NEW."judgeToken" IS DISTINCT FROM OLD."judgeToken" THEN
    RAISE EXCEPTION 'Immutable executor token' USING ERRCODE = '23514';
  END IF;
  IF OLD."state" IN ('COMPLETED', 'REJECTED', 'ERROR') AND
     (NEW."state", NEW."result", NEW."errorCode") IS DISTINCT FROM
     (OLD."state", OLD."result", OLD."errorCode") THEN
    RAISE EXCEPTION 'Terminal case result' USING ERRCODE = '23514';
  END IF;
  IF NEW."state" <> OLD."state" AND NOT (
    (OLD."state" = 'PREPARED' AND NEW."state" = 'DISPATCHING') OR
    (OLD."state" = 'DISPATCHING' AND NEW."state" IN ('QUEUED', 'DISPATCH_UNCERTAIN', 'REJECTED', 'ERROR')) OR
    (OLD."state" = 'DISPATCH_UNCERTAIN' AND NEW."state" = 'QUEUED') OR
    (OLD."state" = 'QUEUED' AND NEW."state" IN ('RUNNING', 'COMPLETED', 'ERROR')) OR
    (OLD."state" = 'RUNNING' AND NEW."state" IN ('COMPLETED', 'ERROR'))
  ) THEN
    RAISE EXCEPTION 'Invalid case transition' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "CaseResult_identity" BEFORE UPDATE ON "CaseResult"
  FOR EACH ROW EXECUTE FUNCTION b11_case_identity();
