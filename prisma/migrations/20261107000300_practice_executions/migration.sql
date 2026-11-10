CREATE TYPE "ExecutionState" AS ENUM ('DISPATCHING', 'QUEUED', 'RUNNING', 'COMPLETED', 'DISPATCH_UNCERTAIN', 'REJECTED', 'ERROR');
CREATE TABLE "CodeExecution" (
    "id" UUID NOT NULL,
    "state" "ExecutionState" NOT NULL DEFAULT 'DISPATCHING',
    "sourceCode" TEXT NOT NULL,
    "stdin" TEXT NOT NULL DEFAULT '',
    "expectedOutput" TEXT,
    "languageId" INTEGER NOT NULL,
    "judgeToken" UUID,
    "result" JSONB,
    "errorCode" VARCHAR(40),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "CodeExecution_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CodeExecution_judgeToken_key" ON "CodeExecution"("judgeToken");
