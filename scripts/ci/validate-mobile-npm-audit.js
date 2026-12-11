import { readFileSync } from "node:fs";

const EXPECTED_IMAGE_SIZE_ADVISORIES = [
  "GHSA-5p2g-fcmc-qvqq",
  "GHSA-w3rx-r6r6-pgpr",
];

// Metro on Expo SDK 54 requires image-size ^1.0.2. Both fixes start in
// 2.0.3, outside that range. The lock topology guard restricts this exception
// to Metro's build-time image metadata reader.
const IMAGE_SIZE_REVIEW_BY = "2027-01-11";
export const metroAuditExceptions = (now = new Date()) =>
  now.toISOString().slice(0, 10) < IMAGE_SIZE_REVIEW_BY ? EXPECTED_IMAGE_SIZE_ADVISORIES : [];

const advisoryId = (value) => {
  if (typeof value?.url !== "string") {
    throw new Error("npm audit returned a direct advisory without a URL");
  }

  const match = value.url.match(/\/advisories\/(GHSA-[a-z0-9-]+)$/i);
  if (!match) {
    throw new Error(`npm audit returned an unrecognized advisory URL: ${value.url}`);
  }
  return match[1];
};

export const validateMobileAuditReport = (report, now = new Date(), mobileLock) => {
  const vulnerabilities = report?.vulnerabilities;
  if (report?.error || !vulnerabilities || typeof vulnerabilities !== "object" || Array.isArray(vulnerabilities)) {
    throw new Error("npm audit report is missing its vulnerabilities map");
  }
  if (!Object.keys(vulnerabilities).length) return;

  const directAdvisories = [];
  const dependencyEdges = new Map();

  for (const [packageName, vulnerability] of Object.entries(vulnerabilities)) {
    if (!vulnerability || typeof vulnerability !== "object") {
      throw new Error(`npm audit returned an invalid record for ${packageName}`);
    }
    if (vulnerability.name !== packageName || !Array.isArray(vulnerability.via)) {
      throw new Error(`npm audit returned an invalid dependency record for ${packageName}`);
    }

    const edges = [];
    for (const cause of vulnerability.via) {
      if (typeof cause === "string") {
        edges.push(cause);
      } else if (cause && typeof cause === "object") {
        directAdvisories.push({ packageName, id: advisoryId(cause) });
      } else {
        throw new Error(`npm audit returned an invalid cause for ${packageName}`);
      }
    }
    dependencyEdges.set(packageName, edges);
  }

  const observedIds = directAdvisories.map(({ id }) => id).sort();
  if (
    JSON.stringify(observedIds)
    !== JSON.stringify([...metroAuditExceptions(now)].sort())
    || directAdvisories.some(({ packageName }) => packageName !== "image-size")
  ) {
    throw new Error(
      `npm audit returned unexpected direct advisories: ${directAdvisories
        .map(({ packageName, id }) => `${packageName}:${id}`)
        .join(", ") || "none"}`,
    );
  }

  const lock = mobileLock ?? JSON.parse(readFileSync(new URL("../../apps/mobile/package-lock.json", import.meta.url), "utf8"));
  const packages = Object.entries(lock.packages);
  const copies = packages.filter(([path]) => path.endsWith("node_modules/image-size"));
  const consumers = packages.filter(([, pkg]) =>
    [pkg.dependencies, pkg.optionalDependencies, pkg.devDependencies, pkg.peerDependencies]
      .some(deps => deps && "image-size" in deps)
  );
  if (copies.length !== 1 || copies[0][1].version !== "1.2.1"
    || consumers.length !== 1 || consumers[0][0] !== "node_modules/metro"
    || consumers[0][1].dependencies?.["image-size"] !== "^1.0.2") {
    throw new Error("The mobile lock no longer has the reviewed Metro-only image-size path");
  }

  for (const [packageName, edges] of dependencyEdges) {
    for (const dependency of edges) {
      if (!dependencyEdges.has(dependency)) {
        throw new Error(
          `npm audit linked ${packageName} to missing vulnerability ${dependency}`,
        );
      }
    }
  }

  const reachesImageSize = (packageName, visiting = new Set()) => {
    if (packageName === "image-size") return true;
    if (visiting.has(packageName)) return false;

    const nextVisiting = new Set(visiting);
    nextVisiting.add(packageName);
    return (dependencyEdges.get(packageName) ?? []).some((dependency) =>
      reachesImageSize(dependency, nextVisiting)
    );
  };

  for (const packageName of dependencyEdges.keys()) {
    if (!reachesImageSize(packageName)) {
      throw new Error(
        `npm audit vulnerability ${packageName} is not transitively caused by image-size`,
      );
    }
  }
};

if (import.meta.main) {
  try {
    const [reportPath, exitCode, scope] = process.argv.slice(2);
    if (reportPath === "--bun-ignores") {
      for (const id of metroAuditExceptions()) console.log(`--ignore=${id}`);
    } else {
      if (!reportPath || !["0", "1"].includes(exitCode)) throw new Error("Expected an npm audit report and exit status 0 or 1");
      const report = JSON.parse(readFileSync(reportPath, "utf8"));
      const counts = report?.metadata?.vulnerabilities;
      if (!counts || report.error) throw new Error("npm audit did not return vulnerability counts");
      console.log(`**F-Droid Android npm lock${scope ? ` (${scope})` : ""}** · ${counts.critical} critical · ${counts.high} high · ${counts.moderate} moderate · ${counts.low} low`);
      for (const [name, record] of Object.entries(report.vulnerabilities)) {
        const ids = [...new Set(record.via.filter(cause => typeof cause === "object").map(advisoryId))];
        if (ids.length) console.log(`- \`${name}\` · ${ids.map(id => `[${id}](https://github.com/advisories/${id})`).join(", ")}`);
      }
      if (exitCode === "1" && !Object.keys(report.vulnerabilities).length) throw new Error("npm audit failed with an empty vulnerability report");
      validateMobileAuditReport(report);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
