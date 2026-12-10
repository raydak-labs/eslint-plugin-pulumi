import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

/**
 * Oxlint JS plugins do not get TypeScript type information (`parserServices` is empty),
 * so this module keeps its own TypeScript `LanguageService` per `tsconfig.json`.
 *
 * - The service is incremental: a program is only rebuilt when a file changed.
 * - The file being linted is always taken from the source text Oxlint passes in, so
 *   positions match even while fixes are applied or in the editor before saving.
 * - Project files are re-checked on disk via their mtime, so long-running processes
 *   (e.g. the Oxc language server) see changes in other files.
 */

export type TypeInfo = {
  checker: ts.TypeChecker;
  sourceFile: ts.SourceFile;
};

type Project = {
  service: ts.LanguageService;
  rootFileNames: Set<string>;
  /** in-memory content (from Oxlint) for linted files */
  overrides: Map<string, { text: string; version: number }>;
};

const NO_CONFIG = "<no tsconfig>";

const projects = new Map<string, Project | undefined>();
const configForDirectory = new Map<string, string>();

const normalize = (fileName: string) => path.resolve(fileName);

function findConfig(fileName: string): string {
  const directory = path.dirname(fileName);
  let config = configForDirectory.get(directory);
  if (config === undefined) {
    config =
      ts.findConfigFile(directory, (f) => ts.sys.fileExists(f)) ?? NO_CONFIG;
    configForDirectory.set(directory, config);
  }
  return config;
}

function parseConfig(configPath: string): ts.ParsedCommandLine | undefined {
  if (configPath === NO_CONFIG) {
    return {
      options: {
        ...ts.getDefaultCompilerOptions(),
        allowJs: true,
        strict: true,
        skipLibCheck: true,
        module: ts.ModuleKind.NodeNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
        target: ts.ScriptTarget.ES2022,
      },
      fileNames: [],
      errors: [],
    };
  }
  return ts.getParsedCommandLineOfConfigFile(
    configPath,
    {},
    {
      ...ts.sys,
      // invalid configs are ignored, the rules then simply report nothing
      onUnRecoverableConfigFileDiagnostic: () => {},
    },
  );
}

function isInNodeModules(fileName: string) {
  return fileName.includes(`${path.sep}node_modules${path.sep}`);
}

function createProject(configPath: string): Project | undefined {
  const parsed = parseConfig(configPath);
  if (!parsed) {
    return undefined;
  }

  const rootFileNames = new Set(parsed.fileNames.map(normalize));
  const overrides = new Map<string, { text: string; version: number }>();
  const defaultLibFileName = ts.getDefaultLibFilePath(parsed.options);
  const libDirectory = path.dirname(defaultLibFileName);

  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => parsed.options,
    getProjectReferences: () => parsed.projectReferences,
    getCurrentDirectory: () =>
      configPath === NO_CONFIG ? process.cwd() : path.dirname(configPath),
    getDefaultLibFileName: () => defaultLibFileName,
    getScriptFileNames: () => [...rootFileNames],
    getScriptVersion: (fileName) => {
      const override = overrides.get(normalize(fileName));
      if (override) {
        return `o${override.version}`;
      }
      // dependencies and the TypeScript lib don't change while linting
      if (isInNodeModules(fileName) || fileName.startsWith(libDirectory)) {
        return "0";
      }
      try {
        return `${fs.statSync(fileName).mtimeMs}`;
      } catch {
        return "missing";
      }
    },
    getScriptSnapshot: (fileName) => {
      const override = overrides.get(normalize(fileName));
      if (override) {
        return ts.ScriptSnapshot.fromString(override.text);
      }
      const text = ts.sys.readFile(fileName);
      return text === undefined
        ? undefined
        : ts.ScriptSnapshot.fromString(text);
    },
    fileExists: (f) => ts.sys.fileExists(f),
    readFile: (f, encoding) => ts.sys.readFile(f, encoding),
    readDirectory: (...args) => ts.sys.readDirectory(...args),
    directoryExists: (d) => ts.sys.directoryExists(d),
    getDirectories: (d) => ts.sys.getDirectories(d),
    realpath: ts.sys.realpath,
    useCaseSensitiveFileNames: () => ts.sys.useCaseSensitiveFileNames,
  };

  return {
    service: ts.createLanguageService(host, ts.createDocumentRegistry()),
    rootFileNames,
    overrides,
  };
}

/**
 * Get a type checker and the TypeScript source file for the file being linted.
 * Returns `undefined` if no type information is available for it.
 */
export function getTypeInfo(
  fileName: string,
  text: string,
): TypeInfo | undefined {
  const file = normalize(fileName);
  const configPath = findConfig(file);

  let project = projects.get(configPath);
  if (!projects.has(configPath)) {
    project = createProject(configPath);
    projects.set(configPath, project);
  }
  if (!project) {
    return undefined;
  }

  // files not matched by the tsconfig are still type-checked with its options
  project.rootFileNames.add(file);

  const previous = project.overrides.get(file);
  if (!previous || previous.text !== text) {
    project.overrides.set(file, {
      text,
      version: (previous?.version ?? 0) + 1,
    });
  }

  const program = project.service.getProgram();
  const sourceFile = program?.getSourceFile(file);
  if (!program || !sourceFile) {
    return undefined;
  }
  return { checker: program.getTypeChecker(), sourceFile };
}

/**
 * Find the TypeScript node which covers exactly the given range
 * (the range of an ESTree node as passed by Oxlint).
 */
export function findTsNode(
  sourceFile: ts.SourceFile,
  start: number,
  end: number,
): ts.Node | undefined {
  let found: ts.Node | undefined;
  const visit = (node: ts.Node) => {
    if (node.end < end || node.pos > start) {
      return;
    }
    if (node.end === end && node.getStart(sourceFile) === start) {
      // keep descending: the innermost node with that range is the expression itself
      found = node;
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sourceFile, visit);
  return found;
}

const PULUMI_PACKAGE_PATH = /[\\/]@pulumi[\\/]pulumi[\\/]/;

/**
 * Whether the type (alias) is the given type declared by `@pulumi/pulumi`,
 * so that types with the same name from other packages or the project itself are ignored.
 */
export function isPulumiType(type: ts.Type, typeName: string): boolean {
  const symbol = type.aliasSymbol ?? type.symbol;
  if (symbol?.getName() !== typeName) {
    return false;
  }
  return (symbol.declarations ?? []).some((declaration) =>
    PULUMI_PACKAGE_PATH.test(declaration.getSourceFile().fileName),
  );
}

/**
 * Whether `pulumi` at the given location refers to the `@pulumi/pulumi` module
 * (e.g. `import * as pulumi from "@pulumi/pulumi"`), so `pulumi.interpolate` can be used there.
 */
export function isPulumiNamespaceInScope(
  checker: ts.TypeChecker,
  location: ts.Node,
): boolean {
  // the innermost binding wins, so a shadowing local `pulumi` is found first
  const symbol = checker
    .getSymbolsInScope(location, ts.SymbolFlags.Value | ts.SymbolFlags.Alias)
    .find((s) => s.getName() === "pulumi");
  if (!symbol) {
    return false;
  }
  // `import type * as pulumi` has no runtime value, so `pulumi.interpolate` can't be used
  if (
    (symbol.declarations ?? []).some(ts.isTypeOnlyImportOrExportDeclaration)
  ) {
    return false;
  }
  const target =
    symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol;
  return (target.declarations ?? []).some(
    (declaration) =>
      ts.isSourceFile(declaration) &&
      PULUMI_PACKAGE_PATH.test(declaration.fileName),
  );
}
