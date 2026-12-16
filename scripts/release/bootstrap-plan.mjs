// First-install plan gate: a bootstrap release runs against an account
// with no Medias resources yet, so its reviewed plan must contain only
// creates. Anything else (update/replace/delete/orphaned/adopted) means
// the account is not empty or the environment does not match the plan, and
// the release must stop before apply. The parser fails closed on output
// it cannot unambiguously read: every comma-separated segment of the
// "Plan:" line must be a known "N to <action>" segment or the single
// optional "N binding changes" segment (binding changes attached to
// creates are expected on a bootstrap). Anything else — including the
// renderer's "N tasks" segment — is rejected as unrecognized.
const actions = ["create", "update", "adopted", "replace", "delete", "orphaned"];
const ansiPattern = /\x1B\[[0-9;?]*[A-Za-z]/g;
const alchemyLogPrefixPattern =
  /^\[\d{2}:\d{2}:\d{2}\.\d{3}\]\s+(?:TRACE|DEBUG|INFO|WARN|ERROR|FATAL): ?/;

// Alchemy's non-interactive LoggingCli prefixes every presented line with a
// wall-clock timestamp and severity (`[HH:MM:SS.mmm] INFO: `) and prints
// variable-duration planning progress lines (`Plan ready (10.3s)`) ahead of
// the deterministic `Plan:` block. Strip formatting and progress headers so
// both bootstrap gating and plan-digest revalidation operate on the exact
// reviewed plan body.
export function canonicalizePlanOutput(planOutput) {
  if (!planOutput) return "";
  const lines = planOutput
    .replace(ansiPattern, "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(alchemyLogPrefixPattern, ""));
  const planIndex = lines.findIndex((line) => line.startsWith("Plan:"));
  return (planIndex === -1 ? lines : lines.slice(planIndex)).join("\n");
}

export function summarizePlanCounts(planOutput) {
  if (!planOutput || planOutput.trim() === "") {
    throw new TypeError("bootstrap plan output is empty");
  }
  const lines = canonicalizePlanOutput(planOutput)
    .split("\n")
    .filter((entry) => entry.startsWith("Plan:"));
  if (lines.length === 0) {
    throw new TypeError("bootstrap plan output has no Plan summary line");
  }
  if (lines.length > 1) {
    throw new TypeError(
      `bootstrap plan output has ${lines.length} Plan summary lines; expected exactly one`,
    );
  }
  const [line] = lines;
  if (/^\s*Plan:\s*no\s+(resources|changes)\b/.test(line)) {
    throw new TypeError(
      "bootstrap plan summary reports no resources or no changes; a first install must create resources",
    );
  }
  const counts = Object.fromEntries(actions.map((action) => [action, 0]));
  const seen = new Set();
  let seenBindingChanges = false;
  const remainder = line.replace(/^\s*Plan:\s*/, "").trim();
  for (const segment of remainder.split(",").map((entry) => entry.trim())) {
    const actionMatch = segment.match(/^(\d+) to (\w+)$/);
    if (actionMatch) {
      const [, count, action] = actionMatch;
      if (!(action in counts)) {
        throw new TypeError(`bootstrap plan summary has unknown action: ${action}`);
      }
      if (seen.has(action)) {
        throw new TypeError(`bootstrap plan summary repeats action: ${action}`);
      }
      seen.add(action);
      counts[action] = Number(count);
      continue;
    }
    if (/^\d+ binding changes$/.test(segment)) {
      if (seenBindingChanges) {
        throw new TypeError("bootstrap plan summary repeats binding changes segment");
      }
      seenBindingChanges = true;
      continue;
    }
    throw new TypeError(`bootstrap plan summary has unrecognized segment: ${segment}`);
  }
  return counts;
}

export function assertBootstrapPlanCreatesOnly(planOutput) {
  const counts = summarizePlanCounts(planOutput);
  const nonCreates = actions.flatMap((action) =>
    action !== "create" && counts[action] > 0 ? [`${counts[action]} to ${action}`] : [],
  );
  if (counts.create === 0) {
    throw new TypeError(
      "bootstrap plan creates nothing; a first install must create its resources",
    );
  }
  if (nonCreates.length > 0) {
    throw new TypeError(
      `bootstrap plan is not creates-only: ${nonCreates.join(", ")}; a first install must not update, replace, delete, orphan, or adopt existing resources`,
    );
  }
  return counts;
}
