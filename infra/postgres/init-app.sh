#!/usr/bin/env bash
set -euo pipefail
# psql reads secrets from the environment, never from SQL/shell interpolation.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<'SQL'
\getenv app_user CODELAB_DB_USER
\getenv app_password CODELAB_DB_PASSWORD
\getenv app_database CODELAB_DB_NAME
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE', :'app_user', :'app_password') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'app_database', :'app_user') \gexec
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'app_database') \gexec
SQL
