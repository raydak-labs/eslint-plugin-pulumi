import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { classicTypeService } from "../src/classic-type-service.js";
import { createNativeTypeService } from "../src/native-type-service.js";

const tmpRoot = fileURLToPath(new URL("fixtures/.tmp", import.meta.url));

const OUTPUT = 'export const v = pulumi.output("x");\n';
const STRING = 'export const v = "x";\n';
const PULUMI = 'import * as pulumi from "@pulumi/pulumi";\n';
const MAIN = 'import { v } from "./dep";\nexport const s = `${v}`;\n';

// the type service lives as long as the process in editors, so files change under it
describe.each([
  ["TypeScript 6", classicTypeService],
  ["TypeScript 7", createNativeTypeService("@typescript/native")],
])("%s", (_, service) => {
  let dir: string;
  const file = (name: string) => path.join(dir, name);
  const write = (name: string, text: string) =>
    fs.writeFileSync(file(name), text);

  /** whether the first `${v}` in the text is an `Output` */
  function isOutput(name: string, text: string) {
    const info = service.getTypeInfo(file(name), text);
    expect(info).toBeDefined();
    const start = text.indexOf("${v}") + 2;
    return info?.isPulumiType(start, start + 1, "Output");
  }

  beforeEach(() => {
    fs.mkdirSync(tmpRoot, { recursive: true });
    dir = fs.mkdtempSync(path.join(tmpRoot, "service-"));
    write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: {
          strict: true,
          module: "esnext",
          moduleResolution: "bundler",
          types: [],
        },
        include: ["*.ts"],
      }),
    );
    write("dep.ts", PULUMI + OUTPUT);
    write("main.ts", MAIN);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("uses the passed text instead of the file on disk", () => {
    const text = `${PULUMI}${OUTPUT}export const s = \`\${v}\`;\n`;
    expect(isOutput("main.ts", text)).toBe(true);
    expect(isOutput("main.ts", text.replace(OUTPUT, STRING))).toBe(false);
    expect(isOutput("main.ts", text)).toBe(true);
    expect(isOutput("main.ts", MAIN)).toBe(true);
  });

  it("sees changes of other files on disk", () => {
    expect(isOutput("main.ts", MAIN)).toBe(true);
    write("dep.ts", STRING);
    expect(isOutput("main.ts", MAIN)).toBe(false);
    write("dep.ts", PULUMI + OUTPUT);
    expect(isOutput("main.ts", MAIN)).toBe(true);
  });

  it("sees unsaved changes of other linted files", () => {
    expect(isOutput("main.ts", MAIN)).toBe(true);
    service.getTypeInfo(file("dep.ts"), STRING);
    expect(isOutput("main.ts", MAIN)).toBe(false);
  });

  it("supports files added after the project was loaded", () => {
    expect(isOutput("main.ts", MAIN)).toBe(true);
    write("later.ts", MAIN);
    expect(isOutput("later.ts", MAIN)).toBe(true);
  });

  it("supports files which do not exist on disk", () => {
    expect(isOutput("main.ts", MAIN)).toBe(true);
    expect(isOutput("unsaved.ts", MAIN)).toBe(true);
  });

  it("finds a missing dependency once it is created", () => {
    fs.rmSync(file("dep.ts"));
    expect(isOutput("main.ts", MAIN)).toBe(false);
    write("dep.ts", PULUMI + OUTPUT);
    expect(isOutput("main.ts", MAIN)).toBe(true);
  });

  it("finds a missing dependency of another file once it is created", () => {
    write("dep.ts", 'export * from "./later";\n');
    expect(isOutput("main.ts", MAIN)).toBe(false);
    write("later.ts", PULUMI + OUTPUT);
    expect(isOutput("main.ts", MAIN)).toBe(true);
  });

  it("uses a changed tsconfig", () => {
    const text = MAIN.replace("./dep", "alias");
    expect(isOutput("main.ts", text)).toBe(false);
    const config = JSON.parse(fs.readFileSync(file("tsconfig.json"), "utf8"));
    config.compilerOptions.paths = { alias: ["./dep.ts"] };
    write("tsconfig.json", JSON.stringify(config));
    expect(isOutput("main.ts", text)).toBe(true);
  });

  it("uses a tsconfig which is created later", () => {
    const text = MAIN.replace("./dep", "alias");
    fs.mkdirSync(file("nested"));
    write("nested/dep.ts", PULUMI + OUTPUT);
    write("nested/main.ts", text);
    expect(isOutput("nested/main.ts", text)).toBe(false);
    const config = JSON.parse(fs.readFileSync(file("tsconfig.json"), "utf8"));
    config.compilerOptions.paths = { alias: ["./dep.ts"] };
    write("nested/tsconfig.json", JSON.stringify(config));
    expect(isOutput("nested/main.ts", text)).toBe(true);
  });

  it("keeps using the passed text if the file is deleted", () => {
    const text = `${MAIN}// unsaved\n`;
    expect(isOutput("main.ts", text)).toBe(true);
    fs.rmSync(file("main.ts"));
    expect(isOutput("main.ts", text)).toBe(true);
    expect(isOutput("main.ts", MAIN)).toBe(true);
  });

  it("uses the passed text again after linting another file", () => {
    const text = `${MAIN}// unsaved\n`;
    expect(isOutput("main.ts", text)).toBe(true);
    fs.rmSync(file("main.ts"));
    service.getTypeInfo(file("dep.ts"), PULUMI + OUTPUT);
    expect(isOutput("main.ts", text)).toBe(true);
  });

  it("keeps earlier type information usable after one update", () => {
    const info = service.getTypeInfo(file("main.ts"), MAIN);
    write("dep.ts", STRING);
    service.getTypeInfo(file("main.ts"), MAIN);
    const start = MAIN.indexOf("${v}") + 2;
    expect(info?.isPulumiType(start, start + 1, "Output")).toBe(true);
  });

  it("does not fail for an invalid tsconfig", () => {
    write("tsconfig.json", "{ invalid");
    expect(() => service.getTypeInfo(file("main.ts"), MAIN)).not.toThrow();
  });
});
