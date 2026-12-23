#!/usr/bin/env bash
# One-off for the lab: widen the blog topic checks on masar_staging, before run-preview.sh.
# Run from /opt/masar-lab with the same reviewed commit. Never touches production or masar_test.
set -euo pipefail
umask 077
[[ "$(pwd -P)" == /opt/masar-lab && -z "${DOCKER_HOST:-}" && "$(docker context show)" == default ]]
[[ "${1:-}" =~ ^[0-9a-f]{40}$ && "$(git rev-parse FETCH_HEAD)" == "$1" ]] || { echo 'Fetch the reviewed commit first'; exit 1; }
exec 9>deploy/lab/private/build.lock
flock -n 9 || { echo 'Preview build already running'; exit 1; }
migrations=packages/db/prisma/migrations
file="$migrations/20261230090000_blog_topics_swimming_online/migration.sql"
# Anything else pending needs its own review.
pending=$(git diff --name-only "$1" -- "$migrations")
[[ -z "$pending" || "$pending" == "$file" ]] || { printf 'Unexpected migrations:\n%s\n' "$pending"; exit 1; }
[[ "$(docker inspect -f '{{.State.Health.Status}}' masar_lab-postgres-1)" == healthy ]]
sql() {
  docker exec -i masar_lab-postgres-1 psql -XAtq -1 -v ON_ERROR_STOP=1 -U lab_owner -d masar_staging
}
git show "$1:$file" | sql
result=$(sql <<'SQL'
SELECT count(*) FROM pg_constraint
WHERE conname IN ('blog_articles_topic_known', 'blog_article_versions_topic_known')
  AND convalidated AND pg_get_constraintdef(oid) LIKE '%swimming%online%';
SQL
)
[[ "$result" == 2 ]] || { echo 'Topic checks not widened'; exit 1; }
# run-preview.sh requires the checkout's migrations to match the commit.
git checkout "$1" -- "$migrations"
echo 'Blog topics ready'
