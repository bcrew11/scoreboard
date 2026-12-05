#!/usr/bin/env bash
# Applies the migrations and seed to a scratch database and runs the SQL integration tests.
# Usage: PGHOST=/tmp PGPORT=54329 PGUSER=postgres tests/sql/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=${TEST_DB:-scoreboard_test}
export PGOPTIONS="-c client_min_messages=warning"
psql -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB" -c "create database $DB"
P="psql -q -v ON_ERROR_STOP=1 -d $DB"
$P -f tests/sql/00_supabase_stub.sql
for f in supabase/migrations/*.sql; do $P -o /dev/null -f "$f"; done
$P -o /dev/null -f supabase/seed/production_games.sql
$P -o /dev/null -f tests/sql/integration.sql
echo "SQL integration tests passed"
