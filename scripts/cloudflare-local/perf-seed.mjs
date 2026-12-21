import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const seedPath = resolve(import.meta.dirname, "postgres/seed.sql");
const reference = "2026-12-21 06:12:01.547+00";
const rawSeed = await readFile(seedPath, "utf8");
const seed = rawSeed.replaceAll("now()", `TIMESTAMPTZ '${reference}'`);
const beginAt = seed.indexOf("BEGIN;");
const commitAt = seed.lastIndexOf("COMMIT;");
if (beginAt < 0 || commitAt < 0) throw new Error("performance seed transaction boundaries missing");
const clock = `
CREATE TEMPORARY TABLE performance_seed_clock AS
SELECT transaction_timestamp() AS seed_now;
`;
const freezeDefaults = `
DO $$
DECLARE
  column_record RECORD;
  seed_now TIMESTAMPTZ := (SELECT seed_now FROM performance_seed_clock);
BEGIN
  FOR column_record IN
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name <> 'schema_migrations'
      AND is_generated = 'NEVER'
      AND data_type IN ('timestamp with time zone', 'timestamp without time zone')
  LOOP
    EXECUTE format(
      'UPDATE public.%I SET %I = $1 WHERE %I = $2',
      column_record.table_name,
      column_record.column_name,
      column_record.column_name
    ) USING TIMESTAMPTZ '${reference}', seed_now;
  END LOOP;
END $$;
`;
process.stdout.write(`${seed.slice(0, beginAt + "BEGIN;".length)}\n${clock}${seed.slice(beginAt + "BEGIN;".length, commitAt)}${freezeDefaults}\nCOMMIT;\n`);
