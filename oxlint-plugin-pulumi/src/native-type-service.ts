import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { SourceFile, Node as TsNode } from "@typescript/native/ast";
import type {
  API,
  ParsedCommandLine,
  RawCompilerOptions,
  Snapshot,
  SyntheticProjectId,
  Symbol as TsSymbol,
} from "@typescript/native/sync";
import {
  findNode,
  PULUMI_PACKAGE_PATH,
  type TypeInfo,
  type TypeService,
} from "./type-info.js";

/**
 * Type information from the TypeScript 7 API (stable since 7.1), which talks to the native
 * compiler in a child process. Every call is a round trip, so state is kept in snapshots:
 *
 * - There is one program per `tsconfig.json`; a new snapshot is only created if a file changed.
 * - The file being linted is always taken from the source text Oxlint passes in, so
 *   positions match even while fixes are applied or in the editor before saving.
 * - Project files are re-checked on disk via their mtime, so long-running processes
 *   (e.g. the Oxc language server) see changes in other files.
 *
 * `@typescript/native` is a development-only alias of `typescript@7` used for its types.
 */

type NativeTypeScript = {
  api: API;
  ast: typeof import("@typescript/native/ast");
  fs: typeof import("@typescript/native/fs");
  sync: typeof import("@typescript/native/sync");
};

type Overrides = Map<
  string,
  {
    text: string;
    /** when the file on disk is newer, it was saved and its content is used */
    modified: number | undefined;
  }
>;

type LintedProject = {
  id: SyntheticProjectId;
  config: ParsedConfig;
  rootFileNames: Set<string>;
  snapshot: Snapshot;
  /** still used by the other rule if a file changed while both rules lint the same file */
  previousSnapshot?: Snapshot;
  /** last seen modification time of the project's own files, `undefined` if missing */
  modified: Map<string, number | undefined>;
  /** content which was passed to the compiler because it differed from the file on disk */
  overrides: Overrides;
};

type ParsedConfig = {
  compilerOptions: RawCompilerOptions;
  fileNames: string[];
  projectReferences?: ParsedCommandLine["projectReferences"];
};

function loadTypeScript(packageName: string): NativeTypeScript {
  const require = createRequire(import.meta.url);
  try {
    // rules are synchronous, so the ES modules can't be loaded with `import()`
    const sync = require(`${packageName}/sync`) as NativeTypeScript["sync"];
    return {
      api: new sync.API(),
      ast: require(`${packageName}/ast`) as NativeTypeScript["ast"],
      fs: require(`${packageName}/fs`) as NativeTypeScript["fs"],
      sync,
    };
  } catch (cause) {
    throw new Error(
      `@raydak/oxlint-plugin-pulumi can't load the TypeScript 7 API: it needs TypeScript >=7.1, Oxlint >=1.98 and Node.js >=20.19 or >=22.12 (${cause})`,
      { cause },
    );
  }
}

function readFile(fileName: string): string | undefined {
  try {
    return fs.readFileSync(fileName, "utf8");
  } catch {
    return undefined;
  }
}

function getModified(fileName: string): number | undefined {
  return fs.statSync(fileName, { throwIfNoEntry: false })?.mtimeMs;
}

function findConfig(fileName: string): string | undefined {
  let directory = path.dirname(fileName);
  for (;;) {
    const config = path.join(directory, "tsconfig.json");
    if (fs.existsSync(config)) {
      return config;
    }
    const parent = path.dirname(directory);
    if (parent === directory) {
      return undefined;
    }
    directory = parent;
  }
}

export function createNativeTypeService(
  packageName = "typescript",
): TypeService {
  const { api, ast, fs: apiFs, sync } = loadTypeScript(packageName);
  const projects = new Map<string | undefined, LintedProject | undefined>();
  const configForDirectory = new Map<string, string | undefined>();

  function getConfig(fileName: string) {
    const directory = path.dirname(fileName);
    if (!configForDirectory.has(directory)) {
      configForDirectory.set(directory, findConfig(fileName));
    }
    return configForDirectory.get(directory);
  }

  function parseConfig(configPath: string | undefined): ParsedConfig {
    if (configPath === undefined) {
      return {
        compilerOptions: {
          allowJs: true,
          strict: true,
          skipLibCheck: true,
          module: sync.ModuleKind.NodeNext,
          moduleResolution: sync.ModuleResolutionKind.NodeNext,
        },
        fileNames: [],
      };
    }
    const { options, fileNames, projectReferences } =
      api.parseConfigFile(configPath);
    return { compilerOptions: options, fileNames, projectReferences };
  }

  /** Files outside of `node_modules`, dependencies don't change while linting. */
  function trackFiles(project: LintedProject) {
    const names = project.snapshot.getProgram(project.id)?.getSourceFileNames();
    for (const name of names ?? []) {
      const file = path.resolve(name);
      if (
        path.isAbsolute(name) &&
        !project.modified.has(file) &&
        !file.includes(`${path.sep}node_modules${path.sep}`)
      ) {
        project.modified.set(file, getModified(file));
      }
    }
  }

  function createProject(
    configPath: string | undefined,
    file: string,
    text: string,
  ): LintedProject {
    const config = parseConfig(configPath);
    const rootFileNames = new Set(config.fileNames.map((f) => path.resolve(f)));
    rootFileNames.add(file);
    const overrides: Overrides = new Map();
    updateOverride(overrides, file, text);

    const snapshot = api.createSnapshot({
      createPrograms: [programParams(config, rootFileNames)],
      fileSystem: createOverlay(overrides),
    });
    const project: LintedProject = {
      id: snapshot.operation.createdPrograms[0].id,
      config,
      rootFileNames,
      snapshot,
      modified: new Map(),
      overrides,
    };
    trackFiles(project);
    return project;
  }

  function programParams(config: ParsedConfig, rootFileNames: Set<string>) {
    return {
      rootFiles: [...rootFileNames],
      compilerOptions: config.compilerOptions,
      options: { projectReferences: config.projectReferences },
    };
  }

  function createOverlay(overrides: Overrides) {
    return apiFs.createFileSystemLayer(
      [...overrides].map(([file, { text }]) => [file, text] as const),
    );
  }

  /** Returns whether the content of the file changed for the compiler. */
  function updateOverride(
    overrides: Overrides,
    file: string,
    text: string,
  ): boolean {
    const previous = overrides.get(file);
    if (previous?.text === text) {
      previous.modified = getModified(file);
      return false;
    }
    // an existing override can only be replaced, snapshots inherit it from the previous one
    if (!previous && readFile(file) === text) {
      return false;
    }
    overrides.set(file, { text, modified: getModified(file) });
    return true;
  }

  function updateProject(project: LintedProject, file: string, text: string) {
    const changed = new Set<string>();
    const created = new Set<string>();
    const deleted = new Set<string>();
    for (const [name, before] of project.modified) {
      const now = getModified(name);
      if (now !== before) {
        project.modified.set(name, now);
        (now === undefined
          ? deleted
          : before === undefined
            ? created
            : changed
        ).add(name);
      }
    }
    for (const [name, override] of project.overrides) {
      if (getModified(name) === override.modified) {
        continue;
      }
      const saved = readFile(name);
      if (
        saved !== undefined &&
        updateOverride(project.overrides, name, saved)
      ) {
        changed.add(name);
      }
    }
    for (const name of deleted) {
      project.overrides.delete(name);
    }
    // the passed text is used even if the file was deleted from disk
    deleted.delete(file);
    if (updateOverride(project.overrides, file, text)) {
      changed.add(file);
    }
    // files not matched by the tsconfig are still type-checked with its options
    const isNewRoot = !project.rootFileNames.has(file);
    project.rootFileNames.add(file);

    if (!isNewRoot && changed.size + created.size + deleted.size === 0) {
      return;
    }
    const snapshot = project.snapshot.update({
      fileSystem: createOverlay(project.overrides),
      // programs are only updated on request
      ensurePrograms: true,
      fileNotifications: {
        changed: [...changed],
        created: [...created],
        deleted: [...deleted],
      },
      ...(isNewRoot && {
        reconfigurePrograms: [
          {
            id: project.id,
            ...programParams(project.config, project.rootFileNames),
          },
        ],
      }),
    });
    project.previousSnapshot?.dispose();
    project.previousSnapshot = project.snapshot;
    project.snapshot = snapshot;
    trackFiles(project);
  }

  const isDeclaredByPulumi = (symbol: TsSymbol) =>
    symbol.declarations.some((d) => PULUMI_PACKAGE_PATH.test(d.path));

  function getTypeInfo(fileName: string, text: string): TypeInfo | undefined {
    const file = path.resolve(fileName);
    const configPath = getConfig(file);
    let project = projects.get(configPath);
    if (project) {
      updateProject(project, file, text);
    } else {
      project = createProject(configPath, file, text);
      projects.set(configPath, project);
    }

    const checker = project.snapshot.getProject(project.id)?.checker;
    const sourceFile = project.snapshot
      .getProgram(project.id)
      ?.getSourceFile(file);
    if (!checker || !sourceFile) {
      return undefined;
    }
    const find = (start: number, end: number) =>
      findNode<TsNode, SourceFile>(sourceFile, start, end);

    return {
      isPulumiType(start, end, typeName) {
        const node = find(start, end);
        const type = node && checker.getTypeAtLocation(node);
        const symbol = type?.getAliasSymbol() ?? type?.getSymbol();
        return symbol?.name === typeName && isDeclaredByPulumi(symbol);
      },
      isPulumiNamespaceInScope(start, end) {
        const node = find(start, end);
        const { Alias, Value } = sync.SymbolFlags;
        // the innermost binding wins, so a shadowing local `pulumi` is found first
        const symbol =
          node && checker.resolveName("pulumi", Value | Alias, node);
        if (!symbol) {
          return false;
        }
        // `import type * as pulumi` has no runtime value, so `pulumi.interpolate` can't be used
        const isTypeOnly = symbol.declarations.some((d) => {
          const declaration = d.resolve();
          return (
            declaration !== undefined &&
            ast.isTypeOnlyImportOrExportDeclaration(declaration)
          );
        });
        if (isTypeOnly) {
          return false;
        }
        const target =
          symbol.flags & Alias ? checker.getAliasedSymbol(symbol) : symbol;
        return (
          target?.declarations.some(
            (d) =>
              d.kind === ast.SyntaxKind.SourceFile &&
              PULUMI_PACKAGE_PATH.test(d.path),
          ) ?? false
        );
      },
    };
  }

  return { getTypeInfo };
}
