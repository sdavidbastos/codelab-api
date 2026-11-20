-- Existing cases were all public. Preserve content, identities, dates and versions.
CREATE TYPE "TestCaseVisibility" AS ENUM ('PUBLIC', 'HIDDEN');
CREATE TYPE "OutputComparisonPolicy" AS ENUM ('judge0_text_rstrip_v1');

ALTER TABLE "Question"
  ADD COLUMN "comparisonPolicy" "OutputComparisonPolicy" NOT NULL DEFAULT 'judge0_text_rstrip_v1';
ALTER TABLE "QuestionVersion"
  ADD COLUMN "comparisonPolicy" "OutputComparisonPolicy" NOT NULL DEFAULT 'judge0_text_rstrip_v1';
ALTER TABLE "QuestionTestCase"
  ADD COLUMN "visibility" "TestCaseVisibility" NOT NULL DEFAULT 'PUBLIC';
ALTER TABLE "QuestionVersionTestCase"
  ADD COLUMN "visibility" "TestCaseVisibility" NOT NULL DEFAULT 'PUBLIC';
