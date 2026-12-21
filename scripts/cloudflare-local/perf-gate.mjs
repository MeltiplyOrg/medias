import { readFile } from "node:fs/promises";

const args = process.argv.slice(2);
let referencePath;
let scale = 1;
let minCount = 400;
const logs = [];
for (let index = 0; index < args.length; index += 1) {
  const argument = args[index];
  if (argument === "--reference") {
    referencePath = args[++index];
  } else if (argument === "--scale") {
    scale = Number(args[++index]);
  } else if (argument === "--min-count") {
    minCount = Number(args[++index]);
  } else {
    logs.push(argument);
  }
}
if (!referencePath || !logs.length || !Number.isFinite(scale) || !Number.isFinite(minCount)) {
  console.error("usage: perf-gate.mjs --reference FILE [--scale N] [--min-count N] RUN_LOG...");
  process.exit(2);
}

function extractSummary(output, path) {
  const marker = '{\n  "medias_k6_summary"';
  const start = output.indexOf(marker);
  if (start < 0) throw new Error(`${path}: missing medias_k6_summary JSON`);
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < output.length; index += 1) {
    const character = output[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
    } else if (character === '"') {
      inString = true;
    } else if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        const parsed = JSON.parse(output.slice(start, index + 1));
        return parsed.medias_k6_summary;
      }
    }
  }
  throw new Error(`${path}: unterminated medias_k6_summary JSON`);
}

async function readSummary(path) {
  const summary = extractSummary(await readFile(path, "utf8"), path);
  if (!summary?.aggregate?.p99 || !summary.endpoints) {
    throw new Error(`${path}: malformed medias_k6_summary`);
  }
  return summary;
}

function millisecond(value) {
  return `${value.toFixed(2)}ms`;
}

const reference = JSON.parse(await readFile(referencePath, "utf8"));
const summaries = [];
for (const path of logs) summaries.push(await readSummary(path));
if (!summaries.length) {
  console.error("at least one k6 run log is required");
  process.exit(2);
}

const endpointNames = Object.keys(reference.endpoints);
const failures = [];
const report = [];
function referenceNoise(name) {
  const bucket = name === "aggregate" ? reference.aggregate : reference.endpoints[name];
  return Number.isFinite(bucket?.noise_floor) ? bucket.noise_floor : 0;
}

function compareBucket(name, referenceP99, buckets) {
  const measured = buckets.map((bucket) => bucket?.p99);
  if (measured.some((value) => !Number.isFinite(value) || value <= 0)) {
    failures.push(`${name}: missing p99 measurement`);
    return;
  }
  if (name === "aggregate" && buckets.some((bucket) => (bucket?.count ?? 0) < minCount)) {
    failures.push(
      `${name}: only ${Math.min(...buckets.map((bucket) => bucket?.count ?? 0))} requests (need ${minCount})`,
    );
  }
  const errorRates = buckets.map((bucket) => bucket?.errors ?? 1);
  if (errorRates.some((rate) => rate !== 0)) {
    failures.push(`${name}: nonzero error rate ${Math.max(...errorRates)}`);
  }
  const observedP99 = measured.reduce((sum, value) => sum + value, 0) / measured.length;
  const noiseFloor = Math.max(...measured) - Math.min(...measured);
  const referenceNoiseFloor = referenceNoise(name);
  const allowed = (referenceP99 + referenceNoiseFloor) * scale;
  report.push(
    `${name}: mean p99 ${millisecond(observedP99)} allowed ${millisecond(allowed)} ` +
      `(reference ${millisecond(referenceP99)}, reference noise ${millisecond(referenceNoiseFloor)}, observed noise ${millisecond(noiseFloor)})`,
  );
  if (observedP99 > allowed) {
    failures.push(
      `${name}: mean p99 ${millisecond(observedP99)} exceeded ${millisecond(allowed)} ` +
        `(reference ${millisecond(referenceP99)}, reference noise ${millisecond(referenceNoiseFloor)}, observed noise ${millisecond(noiseFloor)})`,
    );
  }
}

compareBucket(
  "aggregate",
  reference.aggregate.p99,
  summaries.map((summary) => summary.aggregate),
);
for (const name of endpointNames) {
  compareBucket(
    name,
    reference.endpoints[name].p99,
    summaries.map((summary) => summary.endpoints[name]),
  );
}

for (const line of report) console.log(line);
if (failures.length) {
  for (const failure of failures) console.error(failure);
  process.exit(1);
}
console.log(`performance regression gate passed: ${summaries.length} run(s), scale ${scale}`);
