import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const packageDir = fileURLToPath(new URL("..", import.meta.url));
const fixturesDir = path.join(packageDir, "test", "fixtures");
const oxlintBin = path.join(packageDir, "node_modules", ".bin", "oxlint");

const OUTPUT = "pulumi(no-output-in-template-literal)";
const OUTPUT_INSTANCE = "pulumi(no-output-instance-in-template-literal)";

type Diagnostic = { code: string; filename: string };

const readFixture = (name: string) =>
  fs.readFileSync(path.join(fixturesDir, name), "utf8");

/** Runs the tests in a file per TypeScript version, so they run in parallel. */
export function testPlugin(version: string, packageName: string) {
  // fix tests work on copies next to the fixtures (same tsconfig and node_modules)
  const tmpDir = path.join(fixturesDir, ".tmp", version);
  const configFile = path.join(tmpDir, ".oxlintrc.json");

  function oxlint(args: string[]): Diagnostic[] {
    let stdout: string;
    try {
      stdout = execFileSync(
        oxlintBin,
        ["-c", configFile, "--format", "json", ...args],
        {
          cwd: packageDir,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
    } catch (error) {
      // oxlint exits with 1 when errors are reported
      stdout = (error as { stdout: string }).stdout;
    }
    const { diagnostics } = JSON.parse(stdout) as { diagnostics: Diagnostic[] };
    return diagnostics.filter((d) => d.code.startsWith("pulumi("));
  }

  function lint(fixture: string) {
    return oxlint([path.join(fixturesDir, fixture)]).map((d) => d.code);
  }

  function fix(fixture: string) {
    const copy = path.join(tmpDir, fixture);
    fs.copyFileSync(path.join(fixturesDir, fixture), copy);
    oxlint(["--fix", copy]);
    return fs.readFileSync(copy, "utf8");
  }

  beforeAll(() => {
    // the plugin uses the `typescript` package which is found from its own location
    const modulesDir = path.join(tmpDir, "node_modules");
    fs.mkdirSync(modulesDir, { recursive: true });
    fs.symlinkSync(
      path.join(packageDir, "node_modules", packageName),
      path.join(modulesDir, "typescript"),
      "junction",
    );
    const plugin = path.join(tmpDir, "index.js");
    fs.copyFileSync(path.join(packageDir, "dist", "index.js"), plugin);
    fs.writeFileSync(
      configFile,
      JSON.stringify({
        jsPlugins: [plugin],
        rules: {
          "pulumi/no-output-in-template-literal": "error",
          "pulumi/no-output-instance-in-template-literal": "error",
        },
      }),
    );
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("valid", () => {
    it.each([
      "valid-plain-string.ts",
      "valid-interpolated.ts",
      "valid-local-types.ts",
    ])("%s", (f) => {
      expect(lint(f)).toEqual([]);
    });
  });

  describe("invalid", () => {
    it.each([
      ["invalid-plain-output.ts", OUTPUT],
      ["invalid-plain-output-named-import.ts", OUTPUT],
      ["invalid-plain-oi.ts", OUTPUT_INSTANCE],
      ["invalid-plain-oi-named-import.ts", OUTPUT_INSTANCE],
      ["invalid-after-unicode.ts", OUTPUT],
      // TypeScript resolves `Output<number>` to `OutputInstance<number>` (same as in the ESLint plugin)
      ["invalid-resource-property.ts", OUTPUT_INSTANCE],
      ["invalid-shadowed-pulumi.ts", OUTPUT],
      ["invalid-without-namespace-import.ts", OUTPUT],
      ["invalid-type-only-import.ts", OUTPUT],
    ])("%s reports %s", (f, code) => {
      expect(lint(f)).toEqual([code]);
    });

    it.each([
      "invalid-plain-output.ts",
      "invalid-plain-output-named-import.ts",
      "invalid-plain-oi.ts",
      "invalid-plain-oi-named-import.ts",
      "invalid-after-unicode.ts",
      "invalid-resource-property.ts",
    ])("%s is fixed", (f) => {
      expect(fix(f)).toEqual(readFixture(f.replace(/\.ts$/, ".fixed.ts")));
    });

    it.each([
      "invalid-shadowed-pulumi.ts",
      "invalid-without-namespace-import.ts",
      "invalid-type-only-import.ts",
    ])("%s is not fixed because `pulumi` is not the Pulumi import", (f) => {
      expect(fix(f)).toEqual(readFixture(f));
    });
  });

  it("lints a whole directory in one run", () => {
    const files = oxlint([fixturesDir])
      .map((d) => path.basename(d.filename))
      .filter((f) => !f.includes(".fixed."))
      .sort();
    expect(files).toEqual([
      "invalid-after-unicode.ts",
      "invalid-plain-oi-named-import.ts",
      "invalid-plain-oi.ts",
      "invalid-plain-output-named-import.ts",
      "invalid-plain-output.ts",
      "invalid-resource-property.ts",
      "invalid-shadowed-pulumi.ts",
      "invalid-type-only-import.ts",
      "invalid-without-namespace-import.ts",
    ]);
  });
}
