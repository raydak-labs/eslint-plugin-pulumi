import fs from "node:fs";
import path from "node:path";

/** Modification time of the file or directory, `undefined` if it does not exist. */
export function getModified(fileName: string): number | undefined {
  return fs.statSync(fileName, { throwIfNoEntry: false })?.mtimeMs;
}

/** Not cached, so a config which is added or removed later is noticed. */
export function findConfig(fileName: string): string | undefined {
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

/** Dependencies don't change while linting. */
export function isInNodeModules(fileName: string): boolean {
  return fileName.includes(`${path.sep}node_modules${path.sep}`);
}

function list(directory: string): Set<string> {
  try {
    return new Set(fs.readdirSync(directory));
  } catch {
    return new Set();
  }
}

/**
 * Notices files which are created next to known project files: they may be the target of
 * an import which could not be resolved before.
 */
export class CreatedFiles {
  private readonly directories = new Map<
    string,
    { modified: number | undefined; names: Set<string> }
  >();

  /** Watch the directory of the file. */
  track(fileName: string): void {
    const directory = path.dirname(fileName);
    if (!this.directories.has(directory)) {
      this.directories.set(directory, {
        modified: getModified(directory),
        names: list(directory),
      });
    }
  }

  /** Returns the files created since the last call. */
  take(): string[] {
    const created: string[] = [];
    for (const [directory, previous] of this.directories) {
      const modified = getModified(directory);
      if (modified === previous.modified) {
        continue;
      }
      // editors often save by replacing the file, which does not add a name
      const names = list(directory);
      for (const name of names) {
        if (!previous.names.has(name)) {
          created.push(path.join(directory, name));
        }
      }
      this.directories.set(directory, { modified, names });
    }
    return created;
  }
}
