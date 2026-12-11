import semver from "semver";
import buildLock from "../../bun.lock" with { type: "jsonc" };
import { metroAuditExceptions } from "./validate-mobile-npm-audit.js";

const bulkEndpoint = "https://registry.npmjs.org/-/npm/v1/security/advisories/bulk";
const severities = ["critical", "high", "moderate", "low"];
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);

// In Bun's hoisted text lock, "mobile/query-string" shadows "query-string"
// for the mobile workspace. Each @scope/name is one ancestor, including when nested.
function resolveLockPath(packages, from, name) {
  const parents = from.match(/(?:@[^/]+\/)?[^/]+/g) ?? [];
  while (parents.length) {
    const path = [...parents, name].join("/");
    if (Object.hasOwn(packages, path)) return path;
    parents.pop();
  }
  return Object.hasOwn(packages, name) ? name : undefined;
}

function supports(restriction, target) {
  if (restriction === undefined) return true;
  const values = Array.isArray(restriction) ? restriction : [restriction];
  if (!values.length || !values.every(value => typeof value === "string" && value)) {
    throw new Error(`Invalid platform restriction for ${target}`);
  }
  return !values.includes(`!${target}`) &&
    (values.includes("any") || values.includes(target) || values.every(value => value.startsWith("!")));
}

// The Dev/Stable workflow runs Expo prebuild on Ubuntu x64. Host-only optional
// binaries from other operating systems are not build dependencies on this runner.
export function mobileInventory(lock = buildLock) {
  const workspace = lock.workspaces?.["apps/mobile"];
  if (lock.lockfileVersion !== 1 || (lock.configVersion !== undefined && lock.configVersion !== 1) ||
      !workspace?.name || !isRecord(lock.packages) ||
      lock.packages[workspace.name]?.[0] !== `${workspace.name}@workspace:apps/mobile`) {
    throw new Error("Unrecognized Bun mobile workspace or lockfile format");
  }
  const pending = [workspace.name];
  const visited = new Set();
  const versionsByName = new Map();
  let metroOnlyImageSize = true;
  while (pending.length) {
    const path = pending.pop();
    if (visited.has(path)) continue;
    visited.add(path);
    const entry = lock.packages[path];
    const identity = Array.isArray(entry) && typeof entry[0] === "string" &&
      entry[0].match(/^((?:@[^/@]+\/)?[^/@]+)@(.+)$/);
    if (!identity) throw new Error(`Invalid Bun package identity at ${path}`);
    const [, name, version] = identity;
    const local = version.startsWith("workspace:");
    const metadata = local ? lock.workspaces[version.slice("workspace:".length)] : entry[2];
    if (!isRecord(metadata) || (local && (metadata.name !== name || entry.length !== 1))) {
      throw new Error(`Invalid Bun metadata for ${path}`);
    }
    if (!local) {
      // This repository uses the default public npm registry. Never submit a
      // local/private/custom-registry identity to that registry as a public package.
      if (entry.length !== 4 || entry[1] !== "" || !semver.valid(version) || typeof entry[3] !== "string" || !entry[3]) {
        throw new Error(`Unsupported Bun package source at ${path}`);
      }
      if (!supports(metadata.os, "linux") || !supports(metadata.cpu, "x64") || !supports(metadata.libc, "glibc")) continue;
      if (!versionsByName.has(name)) versionsByName.set(name, new Set());
      versionsByName.get(name).add(version);
    }
    const fields = ["dependencies", "optionalDependencies", "peerDependencies"];
    if (local) fields.push("devDependencies");
    for (const key of Object.keys(metadata)) {
      if (/dependenc/i.test(key) && !fields.includes(key)) throw new Error(`Unsupported Bun field ${path}.${key}`);
    }
    if (metadata.optionalPeers !== undefined && !Array.isArray(metadata.optionalPeers)) {
      throw new Error(`Invalid optional peers at ${path}`);
    }
    for (const field of fields) {
      const edges = metadata[field] === undefined ? {} : metadata[field];
      if (!isRecord(edges)) throw new Error(`Invalid Bun field ${path}.${field}`);
      for (const [dependency, range] of Object.entries(edges)) {
        if (typeof range !== "string") throw new Error(`Invalid Bun dependency at ${path} -> ${dependency}`);
        const target = resolveLockPath(lock.packages, path, dependency);
        if (!target && field === "peerDependencies" && metadata.optionalPeers?.includes(dependency)) continue;
        if (!target) throw new Error(`Missing locked ${field} edge: ${path} -> ${dependency}`);
        const targetIdentity = lock.packages[target][0];
        const registryName = range.startsWith("npm:")
          ? /^npm:((?:@[^/@]+\/)?[^/@]+)(?:@.*)?$/.exec(range)?.[1] : dependency;
        if (/^(file|link):/.test(range)) throw new Error(`Unsupported local Bun source at ${path} -> ${dependency}`);
        if (!registryName || !targetIdentity.startsWith(`${registryName}@`) ||
            (range.startsWith("workspace:") && !targetIdentity.startsWith(`${registryName}@workspace:`))) {
          throw new Error(`Mismatched Bun identity at ${path} -> ${dependency}`);
        }
        if (targetIdentity.startsWith("image-size@") &&
            !(name === "metro" && field === "dependencies" && dependency === "image-size" &&
              range === "^1.0.2" && targetIdentity === "image-size@1.2.1")) {
          metroOnlyImageSize = false;
        }
        pending.push(target);
      }
    }
  }
  if (!versionsByName.size) throw new Error("Bun mobile workspace has no registry packages");
  const packages = Object.fromEntries([...versionsByName].sort(([a], [b]) => a.localeCompare(b))
    .map(([name, versions]) => [name, [...versions].sort(semver.compare)]));
  return { packages, metroOnlyImageSize };
}

export function matchMobileAdvisories({ packages, metroOnlyImageSize }, report, now = new Date()) {
  if (!isRecord(report)) throw new Error("Invalid npm bulk advisory report");
  const findings = [];
  for (const [name, records] of Object.entries(report)) {
    if (!Object.hasOwn(packages, name) || !Array.isArray(records) || !records.length) {
      throw new Error(`Unexpected npm bulk advisory package: ${name}`);
    }
    for (const record of records) {
      const ghsa = /^https:\/\/github\.com\/advisories\/(GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4})$/i.exec(record?.url)?.[1];
      const range = record?.vulnerable_versions;
      // npm's metavulnerability calculator includes prereleases when checking
      // registry ranges. Keep every affected resolved version visible.
      const options = { loose: true, includePrerelease: true };
      if (!isRecord(record) || !Number.isSafeInteger(record.id) || record.id <= 0 ||
          (record.name !== undefined && record.name !== name) || !ghsa || !severities.includes(record.severity) ||
          typeof range !== "string" || !range.trim() || !semver.validRange(range, options)) {
        throw new Error(`Unrecognized npm bulk advisory for ${name}`);
      }
      const versions = packages[name].filter(version => semver.satisfies(version, range, options));
      if (!versions.length) throw new Error(`Registry returned ${ghsa} outside locked ${name} versions`);
      const excepted = name === "image-size" && metroOnlyImageSize &&
        versions.length === 1 && versions[0] === "1.2.1" && metroAuditExceptions(now).includes(ghsa);
      findings.push({ name, versions, ghsa, severity: record.severity, excepted });
    }
  }
  return findings;
}

export async function queryMobileAdvisories(packages, request = fetch) {
  const response = await request(bulkEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(packages),
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`npm bulk advisory endpoint returned HTTP ${response.status}`);
  return response.json();
}

if (import.meta.main) {
  try {
    const [reportPath] = process.argv.slice(2);
    if (!reportPath) throw new Error("Expected an output path for the inventory and raw advisories");
    const inventory = mobileInventory();
    const count = Object.values(inventory.packages).reduce((sum, versions) => sum + versions.length, 0);
    console.log(`**Todo Moe Dev/Stable · mobile bun.lock · Ubuntu x64** · ${count} published package versions (including build tools)`);
    const advisories = await queryMobileAdvisories(inventory.packages);
    await Bun.write(reportPath, JSON.stringify({ packages: inventory.packages, advisories }, null, 2) + "\n");
    const findings = matchMobileAdvisories(inventory, advisories);
    const counts = severities.map(level => `${findings.filter(item => item.severity === level).length} ${level}`);
    const blocking = findings.filter(item => !item.excepted);
    console.log(`${findings.length} direct advisories · ${counts.join(" · ")} · ${blocking.length} blocking`);
    for (const { name, versions, severity, ghsa, excepted } of findings) {
      console.log(`- \`${name}@${versions.join(", ")}\` · ${severity} · [${ghsa}](https://github.com/advisories/${ghsa})${excepted ? " · reviewed Metro exception" : ""}`);
    }
    if (blocking.length) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
