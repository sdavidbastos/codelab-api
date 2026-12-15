-- R1: practice executions require an account. Rows created while practice was
-- anonymous keep "userId" NULL; the API reads only the owner's executions, so
-- they are preserved but no longer reachable. "nextPollAt" throttles reads of
-- the executor per execution, as EvaluationRunTransport does for evaluations.
ALTER TABLE "CodeExecution" ADD COLUMN "userId" UUID;
ALTER TABLE "CodeExecution" ADD COLUMN "nextPollAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "CodeExecution" ADD CONSTRAINT "CodeExecution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

CREATE INDEX "CodeExecution_userId_createdAt_idx" ON "CodeExecution"("userId", "createdAt");
