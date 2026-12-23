import path from "node:path";
import ts from "typescript";
import {
  CreatedFiles,
  findConfig,
  getModified,
  isInNodeModules,
} from "./project-files.js";
import {
  findNode,
  PULUMI_PACKAGE_PATH,
  type TypeInfo,
  type TypeService,
} from "./type-info.js";

/**
 * Type information from the TypeScript 5 and 6 API: one `LanguageService` per `tsconfig.json`.
 *
 * - The service is incremental: a program is only rebuilt when a file changed.
 * - The file being linted is always taken from the source text Oxlint passes in, so
 *   positions match even while fixes are applied or in the editor before saving.
 * - Project files are re-checked on disk via their mtime, so long-running processes
 *   (e.g. the Oxc language server) see changes in other files, new files and the tsconfig.
 */

type Overrides = Map<string, { text: string; version: number }>;

type Project = {
  configModified: number | undefined;
  createdFiles: CreatedFiles;
  service: ts.LanguageService;
  rootFileNames: Set<string>;
  /** in-memory content (from Oxlint) for linted files */
  overrides: Overrides;
  /** changes the version of all project files, so that their imports are resolved again */
  invalidateImports(): void;
};

const projects = new Map<string | undefined, Project | undefined>();

const normalize = (fileName: string) => path.resolve(fileName);

function parseConfig(
  configPath: string | undefined,
): ts.ParsedCommandLine | undefined {
  if (configPath === undefined) {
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

function createProject(
  configPath: string | undefined,
  overrides: Overrides,
): Project | undefined {
  const configModified = configPath ? getModified(configPath) : undefined;
  const parsed = parseConfig(configPath);
  if (!parsed) {
    return undefined;
  }

  const rootFileNames = new Set(parsed.fileNames.map(normalize));
  let importsVersion = 0;
  const defaultLibFileName = ts.getDefaultLibFilePath(parsed.options);
  const libDirectory = path.dirname(defaultLibFileName);

  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => parsed.options,
    getProjectReferences: () => parsed.projectReferences,
    getCurrentDirectory: () =>
      configPath === undefined ? process.cwd() : path.dirname(configPath),
    getDefaultLibFileName: () => defaultLibFileName,
    getScriptFileNames: () => [...rootFileNames],
    getScriptVersion: (fileName) => {
      const override = overrides.get(normalize(fileName));
      if (override) {
        return `o${override.version}-${importsVersion}`;
      }
      // dependencies and the TypeScript lib don't change while linting
      if (isInNodeModules(fileName) || fileName.startsWith(libDirectory)) {
        return "0";
      }
      return `${getModified(fileName) ?? "missing"}-${importsVersion}`;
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
    configModified,
    createdFiles: new CreatedFiles(),
    invalidateImports: () => {
      importsVersion++;
    },
    service: ts.createLanguageService(host, ts.createDocumentRegistry()),
    rootFileNames,
    overrides,
  };
}

function getTypeInfo(fileName: string, text: string): TypeInfo | undefined {
  const file = normalize(fileName);
  const configPath = findConfig(file);

  let project = projects.get(configPath);
  if (
    !projects.has(configPath) ||
    (configPath && getModified(configPath) !== project?.configModified)
  ) {
    project = createProject(configPath, project?.overrides ?? new Map());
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

  if (project.createdFiles.take().length > 0) {
    project.invalidateImports();
  }

  const program = project.service.getProgram();
  for (const { fileName: name } of program?.getSourceFiles() ?? []) {
    const projectFile = normalize(name);
    if (!isInNodeModules(projectFile)) {
      project.createdFiles.track(projectFile);
    }
  }
  const sourceFile = program?.getSourceFile(file);
  if (!program || !sourceFile) {
    return undefined;
  }
  const checker = program.getTypeChecker();
  const find = (start: number, end: number) =>
    findNode<ts.Node, ts.SourceFile>(sourceFile, start, end);
  return {
    isPulumiType(start, end, typeName) {
      const node = find(start, end);
      return (
        node !== undefined &&
        isPulumiType(checker.getTypeAtLocation(node), typeName)
      );
    },
    isPulumiNamespaceInScope(start, end) {
      const node = find(start, end);
      return node !== undefined && isPulumiNamespaceInScope(checker, node);
    },
  };
}

/**
 * Whether the type (alias) is the given type declared by `@pulumi/pulumi`,
 * so that types with the same name from other packages or the project itself are ignored.
 */
function isPulumiType(type: ts.Type, typeName: string): boolean {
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
function isPulumiNamespaceInScope(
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

export const classicTypeService: TypeService = { getTypeInfo };
