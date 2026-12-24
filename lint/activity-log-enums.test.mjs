import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(path.join(repoRoot, file), "utf8");
const source = read("packages/observability/src/activity-logs.ts");
const migration = read("packages/database/migrations/049_activity_logs.sql");
const quoted = (list) =>
  [...list.matchAll(/['"]([^'"]+)['"]/g)]
    .map((match) => match[1])
    .sort((left, right) => left.localeCompare(right));

const enums = [
  ["ACTIVITY_LOG_CATEGORIES", "activity_logs_category_check"],
  ["ACTIVITY_LOG_STATUSES", "activity_logs_status_check"],
  ["ACTIVITY_LOG_SOURCES", "activity_logs_source_check"],
  ["ACTIVITY_LOG_SERVICES", "activity_logs_service_check"],
  ["ACTIVITY_LOG_HTTP_METHODS", "activity_logs_http_method_check"],
];

for (const [constant, constraint] of enums) {
  test(`${constant} matches ${constraint}`, () => {
    const code = source.match(new RegExp(`${constant} = \\[([^\\]]*)\\]`))?.[1];
    const check = migration.match(
      new RegExp(`CONSTRAINT ${constraint}[^(]*CHECK \\([^(]*IN \\(([^)]*)\\)`),
    )?.[1];

    assert.ok(code, `${constant} not found`);
    assert.ok(check, `${constraint} not found`);
    assert.deepEqual(quoted(check), quoted(code));
  });
}
