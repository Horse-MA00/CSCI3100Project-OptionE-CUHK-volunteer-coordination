#!/bin/sh
set -eu

cd "$(dirname "$0")/../.."
export APP_PORT=3101
MYSQL_PASSWORD=$(node -e "process.stdout.write(require('node:crypto').randomBytes(24).toString('hex'))")
export MYSQL_PASSWORD

compose() {
  docker compose -p csci3100-source-browser-qa -f compose.yaml -f test/browser/compose.yaml "$@"
}

# The test database lives on tmpfs and is discarded when this stack stops.
trap 'compose down' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

compose run --build --rm -T web bin/rails db:prepare
BROWSER_TEST_ORGANIZERS=$(compose run --rm -T web bin/rails runner test/browser/organizers.rb)
export BROWSER_TEST_ORGANIZERS
compose up -d --wait web
node --test --test-concurrency=1 test/browser/*.test.cjs
