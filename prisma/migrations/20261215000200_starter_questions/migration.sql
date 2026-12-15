-- Starter exercises: every teacher owns a published copy of each catalog entry.
-- "starterKey" records which entry a question satisfies, so provisioning never
-- duplicates it, even after the teacher renames or revises the copy. Questions
-- authored by hand keep NULL (PostgreSQL allows many NULLs in the unique index).
ALTER TABLE "Question" ADD COLUMN "starterKey" VARCHAR(64);

CREATE UNIQUE INDEX "Question_authorId_starterKey_key" ON "Question"("authorId", "starterKey");
