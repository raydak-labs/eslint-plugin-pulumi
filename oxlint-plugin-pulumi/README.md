# Pulumi Oxlint Plugin

[![npm version](https://img.shields.io/npm/v/@raydak/oxlint-plugin-pulumi)](https://www.npmjs.com/package/@raydak/oxlint-plugin-pulumi)
[![license](https://img.shields.io/npm/l/@raydak/oxlint-plugin-pulumi)](../LICENSE)

[Oxlint](https://oxc.rs/docs/guide/usage/linter) JS plugin with the same rules as [`@raydak/eslint-plugin-pulumi`](../eslint-plugin-pulumi/README.md).

## Rules

| Rule                                            | Description                                                    | Fixable |
| ----------------------------------------------- | -------------------------------------------------------------- | ------- |
| `pulumi/no-output-in-template-literal`          | Disallow usage of Pulumi `Output`s in template literals        | ✅      |
| `pulumi/no-output-instance-in-template-literal` | Disallow usage of Pulumi `OutputInstance` in template literals | ✅      |

The fix prefixes the template literal with `pulumi.interpolate`, so it expects
`import * as pulumi from "@pulumi/pulumi"` in the file.

## Usage

```sh
npm install -D @raydak/oxlint-plugin-pulumi oxlint typescript
# or pnpm add -D @raydak/oxlint-plugin-pulumi oxlint typescript
```

Add the plugin to your `.oxlintrc.json`, see [.oxlintrc.json](../test-playground/.oxlintrc.json) for an example:

```json
{
  "jsPlugins": ["@raydak/oxlint-plugin-pulumi"],
  "rules": {
    "pulumi/no-output-in-template-literal": "error",
    "pulumi/no-output-instance-in-template-literal": "error"
  }
}
```

Enable both rules: depending on the type, TypeScript reports a Pulumi output as
`Output<T>` or as `OutputInstance<T>` (e.g. `Output<number>`).

## How type information works

Both rules need TypeScript type information. Oxlint does not pass type information to
JS plugins (its type-aware mode, `--type-aware`, only exists for built-in rules), so this plugin
asks the TypeScript version installed in your project, using the nearest `tsconfig.json` of each linted file.

- No `--type-aware` flag or `oxlint-tsgolint` is needed for this plugin.
- `typescript` must be installed in the project (peer dependency): 5, 6, or 7.1 and later.
  TypeScript 7.0 is not supported because it has no API.
- TypeScript 7 also needs Node.js 20.19+ or 22.12+, and Oxlint 1.98 or later. Older Oxlint versions
  reserve so much memory that starting the TypeScript compiler can fail with `spawn ENOMEM` on Linux.
- `@pulumi/pulumi` itself still declares `typescript <7` as an optional peer dependency, so npm only
  installs it next to TypeScript 7 with `--legacy-peer-deps`.
- The first file with a template literal pays for building the TypeScript program. For a project
  using `@pulumi/aws` that takes a few seconds, about as long as the ESLint plugin needs.
- Files not included in a `tsconfig.json` are still checked, using that tsconfig's compiler options.

> Oxlint JS plugins are still marked as experimental by Oxlint. This plugin is tested with
> Oxlint `1.98` and TypeScript 6 and 7.1.

### Alternative without this plugin

Oxlint's built-in type-aware rule `typescript/restrict-template-expressions` (requires
`oxlint --type-aware` and `oxlint-tsgolint`) also reports Pulumi outputs in template literals
(as any object), but without the Pulumi-specific message and the `pulumi.interpolate` autofix.
