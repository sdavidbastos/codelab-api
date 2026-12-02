-- CreateTable
CREATE TABLE "EvaluationRunTransport" (
    "runId" UUID NOT NULL,
    "dispatchStartedAt" TIMESTAMPTZ(3),
    "languageId" INTEGER,
    "executorVersion" VARCHAR(128),
    "nextPollAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pollLeaseId" UUID,

    CONSTRAINT "EvaluationRunTransport_pkey" PRIMARY KEY ("runId")
);

-- AddForeignKey
ALTER TABLE "EvaluationRunTransport" ADD CONSTRAINT "EvaluationRunTransport_runId_fkey" FOREIGN KEY ("runId") REFERENCES "EvaluationRun"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;


ALTER TABLE "EvaluationRunTransport" ADD CONSTRAINT "EvaluationRunTransport_metadata_check" CHECK (
  ("dispatchStartedAt" IS NULL AND "languageId" IS NULL AND "executorVersion" IS NULL) OR
  ("dispatchStartedAt" IS NOT NULL AND "languageId" > 0 AND "languageId" IS NOT NULL
    AND "executorVersion" IS NOT NULL AND "executorVersion" ~ '^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$')
);
CREATE FUNCTION b12_transport_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."runId" IS DISTINCT FROM OLD."runId" OR
    (OLD."dispatchStartedAt" IS NOT NULL AND
      (NEW."dispatchStartedAt", NEW."languageId", NEW."executorVersion") IS DISTINCT FROM
      (OLD."dispatchStartedAt", OLD."languageId", OLD."executorVersion")) THEN
    RAISE EXCEPTION 'Immutable dispatch identity' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "EvaluationRunTransport_identity" BEFORE UPDATE ON "EvaluationRunTransport"
  FOR EACH ROW EXECUTE FUNCTION b12_transport_identity();

-- A late ORIGINAL response can also confirm definite rejection, never a new POST.
CREATE OR REPLACE FUNCTION b11_case_identity() RETURNS trigger LANGUAGE plpgsql AS $$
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
    (OLD."state" = 'DISPATCH_UNCERTAIN' AND NEW."state" IN ('QUEUED', 'REJECTED')) OR
    (OLD."state" = 'QUEUED' AND NEW."state" IN ('RUNNING', 'COMPLETED', 'ERROR')) OR
    (OLD."state" = 'RUNNING' AND NEW."state" IN ('COMPLETED', 'ERROR'))
  ) THEN
    RAISE EXCEPTION 'Invalid case transition' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
