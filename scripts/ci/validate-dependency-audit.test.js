import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { parse } from "yaml";

import { metroAuditExceptions, validateMobileAuditReport } from "./validate-mobile-npm-audit.js";

const rootRequire = createRequire(import.meta.url);
const rootDirectory = dirname(rootRequire.resolve("../../package.json"));
const readWorkflow = () => readFileSync(".github/workflows/dependency-audit.yml", "utf8").replace(/\r\n/g, "\n");

const IMAGE_SIZE_ADVISORIES = ["GHSA-5p2g-fcmc-qvqq", "GHSA-w3rx-r6r6-pgpr"];
const BEFORE_REVIEW = new Date("2027-01-10T23:59:59Z");
const AFTER_REVIEW = new Date("2027-01-11T00:00:00Z");

const REQUIRED_PULL_REQUEST_PATHS = [
  ".bun-version",
  ".github/workflows/dependency-audit.yml",
  ".github/workflows/moe-build-android.yml",
  "**/package-lock.json",
  "apps/*/package.json",
  "apps/mobile/scripts/fdroid_strip_deps.js",
  "apps/desktop/src-tauri/Cargo.lock",
  "apps/desktop/src-tauri/Cargo.toml",
  "bun.lock",
  "bunfig.toml",
  "package.json",
  "packages/*/package.json",
  "scripts/ci/audit-mobile-bun.js",
  "scripts/ci/validate-dependency-audit.test.js",
  "scripts/ci/validate-mobile-npm-audit.js",
  "tools/eas-cli/package.json",
];

const TRACKED_NPM_LOCKFILES = execFileSync(
  "git",
  ["ls-files", "*package-lock.json"],
  { encoding: "utf8" },
).trim().split("\n").filter(Boolean).sort();

test("Expo's subprocess helper and React Native's devtools use patched compatible packages", () => {
  const mobileLock = JSON.parse(readFileSync("apps/mobile/package-lock.json", "utf8"));
  for (const [name, version] of [["cross-spawn", "7.1.2"], ["shell-quote", "1.12.0"]]) {
    const copies = Object.entries(mobileLock.packages)
      .filter(([path]) => path.endsWith(`node_modules/${name}`))
      .map(([, metadata]) => metadata.version);
    expect(new Set(copies)).toEqual(new Set([version]));
  }
  const mobile = createRequire(rootRequire.resolve("../../apps/mobile/package.json"));
  const fromDependency = (from, name) => createRequire(from.resolve(`${name}/package.json`));
  const expoCli = fromDependency(fromDependency(mobile, "expo"), "@expo/cli");
  const spawnAsync = fromDependency(expoCli, "@expo/spawn-async");
  const devtools = fromDependency(fromDependency(mobile, "react-native"), "react-devtools-core");
  expect(spawnAsync("cross-spawn/package.json").version).toBe("7.1.2");
  expect(devtools("shell-quote/package.json").version).toBe("1.12.0");
  const child = spawnAsync("cross-spawn").sync("node", ["-p", "6 * 7"], { encoding: "utf8" });
  expect(child.status).toBe(0);
  expect(child.stdout.trim()).toBe("42");
  const shell = devtools("shell-quote");
  expect(shell.parse(shell.quote(["two words", "收件箱"]))).toEqual(["two words", "收件箱"]);
});

test("Bun audit exceptions expire and stay limited to Metro's locked build dependency", () => {
  const workflow = readWorkflow();
  const lockfile = readFileSync("bun.lock", "utf8");

  expect(metroAuditExceptions(BEFORE_REVIEW)).toEqual(IMAGE_SIZE_ADVISORIES);
  expect(metroAuditExceptions(AFTER_REVIEW)).toEqual([]);
  expect(workflow).toContain("scripts/ci/validate-mobile-npm-audit.js --bun-ignores");
  expect(workflow).not.toContain("--ignore=");

  const imageSizeReferences = lockfile.match(/"image-size": "[^"]+"/g) ?? [];
  expect(imageSizeReferences).toEqual([
    '"image-size": "bin/image-size.js"',
    '"image-size": "^1.0.2"',
  ]);
  expect(lockfile).toContain('["image-size@1.2.1"');
  expect(lockfile).toMatch(
    /\["metro@[^\n]+"[^\n]+"dependencies": \{[^\n]+"image-size": "\^1\.0\.2"/,
  );
});

test("mobile query parsing keeps the pinned decoder and idempotent postinstall repair for every real consumer", () => {
  const rootManifest = JSON.parse(readFileSync("package.json", "utf8"));
  const mobileManifest = JSON.parse(readFileSync("apps/mobile/package.json", "utf8"));
  const mobileLock = JSON.parse(readFileSync("apps/mobile/package-lock.json", "utf8"));
  const bunLock = readFileSync("bun.lock", "utf8");
  const compatibilityPatch = readFileSync(
    "patches/query-string@7.1.3.patch",
    "utf8",
  );

  expect(rootManifest.dependencies["decode-uri-component"]).toBe("0.5.1");
  expect(rootManifest.dependencies["query-string"]).toBe("^9.3.1");
  expect(rootManifest.overrides["decode-uri-component"]).toBe("0.5.1");
  expect(rootManifest.resolutions["decode-uri-component"]).toBe("0.5.1");
  // Bun 1.3.5 on Windows can race the same patched-package rename across
  // consumers. The equivalent repair now runs after linking; registering both
  // mechanisms would reintroduce that failure instead of adding protection.
  expect(rootManifest.patchedDependencies?.["query-string@7.1.3"]).toBeUndefined();
  expect(mobileManifest.patchedDependencies?.["query-string@7.1.3"]).toBeUndefined();
  expect(bunLock).not.toMatch(/^\s*"query-string@7\.1\.3"\s*:/m);
  expect(rootManifest.scripts.postinstall).toBe(
    "node apps/mobile/scripts/patch_query_string_cjs.js",
  );
  expect(mobileManifest.dependencies["decode-uri-component"]).toBe("0.5.1");
  expect(mobileManifest.dependencies["query-string"]).toBe("7.1.3");
  expect(mobileManifest.overrides["decode-uri-component"]).toBe("0.5.1");
  expect(mobileManifest.overrides["query-string"]).toBe("7.1.3");
  expect(mobileManifest.scripts.postinstall).toBe(
    "node scripts/patch_query_string_cjs.js",
  );
  expect(compatibilityPatch).toContain(
    "const decodeComponent = decodeComponentModule.default ?? decodeComponentModule;",
  );

  const decodeVersions = new Set();
  const queryStringVersions = new Set();
  for (const [path, metadata] of Object.entries(mobileLock.packages)) {
    if (
      path === "node_modules/decode-uri-component" ||
      path.endsWith("/node_modules/decode-uri-component")
    ) {
      decodeVersions.add(metadata.version);
    }
    if (
      path === "node_modules/query-string" ||
      path.endsWith("/node_modules/query-string")
    ) {
      queryStringVersions.add(metadata.version);
    }
  }
  expect([...decodeVersions]).toEqual(["0.5.1"]);
  expect([...queryStringVersions]).toEqual(["7.1.3"]);
  expect(bunLock).toContain('["decode-uri-component@0.5.1"');
  expect(new Set(bunLock.match(/\["decode-uri-component@[^"]+"/g))).toEqual(new Set(['["decode-uri-component@0.5.1"']));
  expect(new Set(bunLock.match(/\["query-string@[^\"]+"/g))).toEqual(new Set([
    '["query-string@7.1.3"',
    '["query-string@9.3.1"',
  ]));

  const { hasCompatibleImport, patchAllQueryStringConsumers } = rootRequire(
    "../../apps/mobile/scripts/patch_query_string_cjs.js",
  );
  const compatibleImport = [
    "const decodeComponentModule = require('decode-uri-component');",
    "const decodeComponent = decodeComponentModule.default ?? decodeComponentModule;",
  ];
  expect(hasCompatibleImport(compatibleImport.join("\n"))).toBe(true);
  expect(hasCompatibleImport(compatibleImport.join("\r\n"))).toBe(true);
  expect(hasCompatibleImport("const decodeComponent = require('decode-uri-component');")).toBe(false);

  const compatibilityScript = readFileSync(
    "apps/mobile/scripts/patch_query_string_cjs.js", "utf8",
  );
  expect(compatibilityScript).toMatch(
    /if\s*\(require\.main\s*===\s*module\)\s*\{\s*patchAllQueryStringConsumers\(\);\s*\}/,
  );

  // Resolve the four callers independently of the repair's own directory list.
  // Hoisting may share files, but no caller (including native's nested core)
  // may silently fall back to an unpatched or wrong-version parser.
  const mobilePackage = rootRequire.resolve("../../apps/mobile/package.json");
  const mobileRequire = createRequire(mobilePackage);
  const nativeRequire = createRequire(mobileRequire.resolve("@react-navigation/native/package.json"));
  const consumerPackages = [
    mobilePackage,
    mobileRequire.resolve("@react-navigation/core/package.json"),
    nativeRequire.resolve("@react-navigation/core/package.json"),
    mobileRequire.resolve("expo-router/package.json"),
  ];
  const queryEntries = consumerPackages.map((consumerPackage) => {
    const entry = createRequire(consumerPackage).resolve("query-string");
    const queryMetadata = JSON.parse(readFileSync(join(dirname(entry), "package.json"), "utf8"));
    const decoder = createRequire(entry).resolve("decode-uri-component");
    const decoderMetadata = JSON.parse(readFileSync(join(dirname(decoder), "package.json"), "utf8"));
    expect(queryMetadata.version).toBe("7.1.3");
    expect(decoderMetadata.version).toBe("0.5.1");
    expect(decoderMetadata.type).toBe("module");
    // Assert the installed repair before invoking it: the test must not heal a
    // missing postinstall and then report that installation was already safe.
    expect(hasCompatibleImport(readFileSync(entry, "utf8"))).toBe(true);
    return entry;
  });
  const before = new Map(queryEntries.map((entry) => [entry, readFileSync(entry, "utf8")]));
  expect(new Set(patchAllQueryStringConsumers())).toEqual(new Set(consumerPackages.map(dirname)));

  // Execute both actual lifecycle entrypoints with Node, not Bun's more
  // permissive require(ESM), and prove repeated runs leave every copy unchanged.
  execFileSync("node", ["apps/mobile/scripts/patch_query_string_cjs.js"], { cwd: rootDirectory });
  execFileSync("node", ["scripts/patch_query_string_cjs.js"], { cwd: dirname(mobilePackage) });
  for (const [entry, source] of before) expect(readFileSync(entry, "utf8")).toBe(source);
  const decoded = execFileSync("node", ["--input-type=commonjs", "-e", `
    const assert = require('node:assert/strict');
    const entries = process.argv.slice(1);
    for (const entry of entries) {
      const queryString = require(entry);
      assert.equal(typeof queryString.parse, 'function');
      assert.deepEqual({ ...queryString.parse('screen=Inbox%20Today&tag=next&title=%E6%94%B6%E4%BB%B6%E7%AE%B1&plus=a%2Bb') }, {
        screen: 'Inbox Today', tag: 'next', title: '收件箱', plus: 'a+b',
      });
    }
    process.stdout.write(JSON.stringify({ checked: entries.length }));
  `, ...queryEntries], { cwd: rootDirectory, encoding: "utf8" });
  expect(JSON.parse(decoded)).toEqual({ checked: 4 });
}, 30_000); // Three cold Node processes exercise both Windows postinstall entrypoints and the decoder.

test("dependency changes run the audit before merge", () => {
  const workflow = readWorkflow();
  const pullRequestBlock = workflow.match(/\n  pull_request:\n    paths:\n((?:      - .+\n)+)/)?.[1];

  expect(pullRequestBlock).toBeDefined();
  const paths = pullRequestBlock
    .trim()
    .split("\n")
    .map((line) => line.replace(/^\s*-\s*/, "").replace(/^['\"]|['\"]$/g, ""))
    .sort();

  expect(paths).toEqual([...REQUIRED_PULL_REQUEST_PATHS].sort());
  expect(workflow).toContain('cron: "23 3 * * 1"');
  expect(workflow).toMatch(/\n  workflow_dispatch:\s*\n/);
});

test("F-Droid production and development scopes label their audit summaries independently", () => {
  const job = parse(readWorkflow()).jobs["android-audit"];
  expect(job.needs).toBeUndefined();
  expect(job.strategy["fail-fast"]).toBe(false);
  expect(job.strategy.matrix.include.map(entry => entry.dev)).toEqual(["--omit=dev", "--include=dev"]);
  const command = job.steps.find(step => step.run?.includes("npm audit")).run;
  expect(command).toContain('npm audit --prefix apps/mobile --workspaces=false --package-lock-only "${{ matrix.dev }}"');
  expect(command).toContain('"$status" "${{ matrix.scope }}"');
  expect(command).toContain("GITHUB_STEP_SUMMARY");
  expect(command).toContain("set -euo pipefail");
  expect(command).not.toContain("|| true");
});

test("Dev and Stable audit the mobile Bun graph including the build packages stripped from F-Droid", async () => {
  const workflow = parse(readWorkflow());
  const job = workflow.jobs["android-bun-audit"];
  expect(job, "The F-Droid npm lock omits Expo's Dev/Stable build dependencies").toBeDefined();
  expect(job.needs).toBeUndefined();
  expect(job["runs-on"]).toBe(parse(readFileSync(".github/workflows/moe-build-android.yml", "utf8")).jobs.build["runs-on"]);
  expect(job.steps.some(step => step.run?.includes("scripts/ci/audit-mobile-bun.js"))).toBe(true);
  expect(job.steps.some(step => step.run?.includes("GITHUB_STEP_SUMMARY"))).toBe(true);
  expect(job.steps.some(step => step.run?.includes("set -euo pipefail"))).toBe(true);
  expect(job.steps.some(step => step.uses?.startsWith("actions/upload-artifact@") && step.if.includes("!cancelled()"))).toBe(true);
  expect(workflow.jobs["android-audit"].name).toContain("F-Droid");

  const { mobileInventory } = await import("./audit-mobile-bun.js");
  const { packages: inventory } = mobileInventory();
  const fdroid = JSON.parse(readFileSync("apps/mobile/package-lock.json", "utf8")).packages;
  const mobile = createRequire(rootRequire.resolve("../../apps/mobile/package.json"));
  const devClient = createRequire(mobile.resolve("expo-dev-client/package.json"));
  for (const [name, version] of Object.entries({
    "expo-dev-client": "6.0.21",
    "expo-dev-launcher": "6.0.21",
    "expo-dev-menu": "7.0.19",
    "expo-dev-menu-interface": "2.0.0",
    "expo-manifests": "1.0.11",
    "expo-updates-interface": "2.0.0",
  })) {
    const installed = (name === "expo-dev-client" ? mobile : devClient)(`${name}/package.json`);
    expect(installed).toMatchObject({ name, version });
    expect(inventory[name]).toContain(version);
    expect(Object.keys(fdroid).some(path => path.endsWith(`node_modules/${name}`))).toBe(false);
  }
  expect(inventory["query-string"]).toEqual(["7.1.3"]); // Other workspaces also lock 9.3.1.
  expect(inventory["date-fns-jalali"]).toContain("4.4.0-0"); // Via workspace @mindwtr/core.
  expect(inventory["@mindwtr/core"]).toBeUndefined();
  expect(inventory.mobile).toBeUndefined();
  expect(inventory["@esbuild/linux-x64"]).toContain("0.25.12"); // Ubuntu build host.
  expect(inventory["@esbuild/darwin-arm64"]).toBeUndefined();
  expect(inventory["string-width-cjs"]).toBeUndefined(); // npm alias for string-width@4.2.3.
  expect(inventory["string-width"]).toContain("4.2.3");
  expect(inventory["@tauri-apps/cli"]).toBeUndefined(); // Desktop-only.
  expect(inventory["better-sqlite3"]).toBeUndefined(); // MCP-only.
}, 30_000); // Resolve the real Expo consumers and parse both release locks on a cold checkout.

test("the Bun audit sends only reachable registry versions and stops on missing or unsupported sources", async () => {
  const { mobileInventory, queryMobileAdvisories } = await import("./audit-mobile-bun.js");
  const lock = {
    lockfileVersion: 1,
    workspaces: { "apps/mobile": { name: "mobile", devDependencies: { tool: "*" } } },
    packages: {
      mobile: ["mobile@workspace:apps/mobile"],
      tool: ["tool@2.0.0", "", { dependencies: { alias: "npm:published@^1" }, peerDependencies: { unused: "*" }, optionalPeers: ["unused"] }, "sha512-fixture"],
      alias: ["published@9.0.0", "", {}, "sha512-fixture"],
      "tool/alias": ["published@1.0.0-beta.1", "", {}, "sha512-fixture"],
    },
  };
  const { packages } = mobileInventory(lock);
  expect(packages).toEqual({ published: ["1.0.0-beta.1"], tool: ["2.0.0"] });
  const seen = [];
  const reported = await queryMobileAdvisories(packages, async (url, init) => {
    seen.push([url, init.method, JSON.parse(init.body)]);
    return Response.json({});
  });
  expect(reported).toEqual({});
  expect(seen).toEqual([["https://registry.npmjs.org/-/npm/v1/security/advisories/bulk", "POST", packages]]);
  await expect(queryMobileAdvisories(packages, async () => new Response("unavailable", { status: 503 }))).rejects.toThrow(/503/);
  await expect(queryMobileAdvisories(packages, async () => new Response("not JSON"))).rejects.toThrow();
  const changed = structuredClone(lock);
  expect(() => mobileInventory({ ...lock, configVersion: 99 })).toThrow(/format/);
  changed.packages.tool[2].dependencies.missing = "*";
  expect(() => mobileInventory(changed)).toThrow(/Missing locked/);
  changed.packages.tool[2].dependencies = { alias: "workspace:*" };
  expect(() => mobileInventory(changed)).toThrow(/workspace|identity/i);
  changed.packages.tool[2].dependencies = { alias: "npm:private-other@^1" };
  expect(() => mobileInventory(changed)).toThrow(/identity/);
  changed.packages.tool[2].dependencies = { alias: "file:private/vendor" };
  changed.packages["tool/alias"] = ["internal@file:private/vendor"];
  expect(() => mobileInventory(changed)).toThrow(/metadata|source|identity/);
});

test("self-build advisory ranges select exact versions and only the reviewed Metro path gets its dated exception", async () => {
  const { mobileInventory, matchMobileAdvisories } = await import("./audit-mobile-bun.js");
  const inventory = mobileInventory();
  // npm's bulk endpoint identifies the package by its map key. The returned
  // advisory objects have a numeric ID and can omit a repeated package name.
  const record = (range, ghsa) => ({
    id: 1234567, severity: "high", url: `https://github.com/advisories/${ghsa}`, vulnerable_versions: range,
  });
  const babel = record("<7.29.0", "GHSA-abcd-1234-5678");
  const image = record("<2.0.3", IMAGE_SIZE_ADVISORIES[0]);
  const raw = { "@babel/traverse": [babel], "image-size": [image] };
  expect(inventory.packages["@babel/traverse"]).toEqual(["7.28.5", "7.29.7"]);
  expect(matchMobileAdvisories(inventory, raw, BEFORE_REVIEW)).toMatchObject([
    { name: "@babel/traverse", versions: ["7.28.5"], excepted: false },
    { name: "image-size", versions: ["1.2.1"], excepted: true },
  ]);
  expect(matchMobileAdvisories(inventory, raw, AFTER_REVIEW)[1].excepted).toBe(false);
  const { default: lock } = await import("../../bun.lock", { with: { type: "jsonc" } });
  const changed = structuredClone(lock);
  changed.workspaces["apps/mobile"].dependencies["image-size"] = "1.2.1";
  expect(matchMobileAdvisories(mobileInventory(changed), raw, BEFORE_REVIEW)[1].excepted).toBe(false);
  expect(() => matchMobileAdvisories(inventory, { "@babel/traverse": [{ ...babel, vulnerable_versions: "<7.0" }] })).toThrow(/outside locked/);
  expect(() => matchMobileAdvisories(inventory, { "@babel/traverse": [{ ...babel, severity: "unknown" }] })).toThrow(/Unrecognized/);
  expect(() => matchMobileAdvisories(inventory, { "@babel/traverse": [{ ...babel, name: "wrong-package" }] })).toThrow(/Unrecognized/);
  expect(() => matchMobileAdvisories(inventory, { "desktop-only": [babel] })).toThrow(/Unexpected/);
  expect(() => matchMobileAdvisories(inventory, [])).toThrow(/Invalid/);
});

test("every tracked npm package lock triggers and runs its own audit", () => {
  const workflow = readWorkflow();
  const pullRequestBlock = workflow.match(/\n  pull_request:\n    paths:\n((?:      - .+\n)+)/)?.[1] ?? "";
  const pullRequestPaths = pullRequestBlock
    .trim()
    .split("\n")
    .map((line) => line.replace(/^\s*-\s*/, "").replace(/^['\"]|['\"]$/g, ""));

  expect(pullRequestPaths).toContain("**/package-lock.json");

  const otherJob = parse(workflow).jobs["other-npm-audits"];
  expect(otherJob.strategy["fail-fast"]).toBe(false);
  expect(otherJob.steps.some(step => step.run?.includes('npm audit --prefix "${{ matrix.prefix }}"'))).toBe(true);
  const auditedPrefixes = ["apps/mobile", ...otherJob.strategy.matrix.prefix].sort();
  expect(auditedPrefixes).toEqual(
    TRACKED_NPM_LOCKFILES.map((lockfile) => dirname(lockfile)).sort(),
  );

  expect(workflow).toContain(
    '--audit-level=low --json > "$mobile_audit_report" || status=$?',
  );
  expect(workflow).toContain(
    'bun scripts/ci/validate-mobile-npm-audit.js "$mobile_audit_report" "$status"',
  );
});

const advisory = (id) => ({
  url: `https://github.com/advisories/${id}`,
});

const allowedMobileAuditReport = () => ({
  vulnerabilities: {
    "image-size": {
      name: "image-size",
      via: IMAGE_SIZE_ADVISORIES.map(advisory),
    },
    metro: {
      name: "metro",
      via: ["image-size", "metro-config"],
    },
    "metro-config": {
      name: "metro-config",
      via: ["metro", "image-size"],
    },
  },
});

test("mobile npm audit accepts only the exact Metro image-size advisory closure", () => {
  const validate = (report) => validateMobileAuditReport(report, BEFORE_REVIEW);
  expect(() => validate(allowedMobileAuditReport())).not.toThrow();
  expect(() => validateMobileAuditReport(allowedMobileAuditReport(), AFTER_REVIEW)).toThrow(/unexpected direct advisories/);
  expect(() => validateMobileAuditReport({ vulnerabilities: {} }, AFTER_REVIEW)).not.toThrow();
  expect(() => validate({ error: { code: "EUNAVAILABLE" }, vulnerabilities: {} })).toThrow();
  const mobileLock = JSON.parse(readFileSync("apps/mobile/package-lock.json", "utf8"));
  mobileLock.packages[""].dependencies["image-size"] = "1.2.1";
  expect(() => validateMobileAuditReport(allowedMobileAuditReport(), BEFORE_REVIEW, mobileLock)).toThrow(/Metro/);

  const unexpectedAdvisory = allowedMobileAuditReport();
  unexpectedAdvisory.vulnerabilities["image-size"].via.push(
    advisory("GHSA-unexpected-advisory"),
  );
  expect(() => validate(unexpectedAdvisory)).toThrow(
    /unexpected direct advisories/,
  );

  const missingAdvisory = allowedMobileAuditReport();
  missingAdvisory.vulnerabilities["image-size"].via.pop();
  expect(() => validate(missingAdvisory)).toThrow(
    /unexpected direct advisories/,
  );

  const unrelatedCycle = allowedMobileAuditReport();
  unrelatedCycle.vulnerabilities.unrelated = {
    name: "unrelated",
    via: ["unrelated-helper"],
  };
  unrelatedCycle.vulnerabilities["unrelated-helper"] = {
    name: "unrelated-helper",
    via: ["unrelated"],
  };
  expect(() => validate(unrelatedCycle)).toThrow(
    /not transitively caused by image-size/,
  );
});
