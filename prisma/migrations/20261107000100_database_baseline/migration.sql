-- Infrastructure baseline. Domain tables start in B04 and subsequent tasks.
CREATE SCHEMA IF NOT EXISTS "public";
-- Only the database owner may create application objects in this schema.
REVOKE ALL ON SCHEMA "public" FROM PUBLIC;
