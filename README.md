<div align="center">

# Pulumi Lint Plugins

**ESLint and Oxlint plugins that catch Pulumi `Output` values in TypeScript template literals.**<br>
Type-aware rules with an autofix to `pulumi.interpolate`.

[![CI](https://github.com/raydak-labs/eslint-plugin-pulumi/actions/workflows/ci.yml/badge.svg)](https://github.com/raydak-labs/eslint-plugin-pulumi/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/raydak-labs/eslint-plugin-pulumi)](https://github.com/raydak-labs/eslint-plugin-pulumi/releases/latest)
[![License](https://img.shields.io/github/license/raydak-labs/eslint-plugin-pulumi)](LICENSE)
[![ESLint plugin](https://img.shields.io/npm/v/@raydak/eslint-plugin-pulumi?label=eslint)](https://www.npmjs.com/package/@raydak/eslint-plugin-pulumi)
[![Oxlint plugin](https://img.shields.io/npm/v/@raydak/oxlint-plugin-pulumi?label=oxlint)](https://www.npmjs.com/package/@raydak/oxlint-plugin-pulumi)

[ESLint](eslint-plugin-pulumi/README.md) · [Oxlint](oxlint-plugin-pulumi/README.md) · [Biome](docs/biome.md) · [Contributing](CONTRIBUTING.md)

</div>

## Why

A Pulumi `Output` inside a template literal compiles, then puts an error message into your resource instead of the value.

- **Catches both types**: `Output` and `OutputInstance`.
- **Fixes it for you**: prefixes the literal with `pulumi.interpolate` when the file has a `pulumi` namespace import.
- **Your linter**: the same rules for ESLint and for Oxlint.

It is derived from [pulumi/eslint-plugin-pulumi](https://github.com/pulumi/eslint-plugin-pulumi), which is not really maintained.

## Install

```sh
npm install -D @raydak/eslint-plugin-pulumi eslint typescript-eslint
# or for Oxlint:
npm install -D @raydak/oxlint-plugin-pulumi oxlint typescript
```

Then configure it: [ESLint](eslint-plugin-pulumi/README.md#usage) or [Oxlint](oxlint-plugin-pulumi/README.md#usage).

## Features

### Rules

- **`no-output-in-template-literal`**: disallows `Output` values in template literals.
- **`no-output-instance-in-template-literal`**: the same for `OutputInstance` values.

Using Biome? There is no Biome plugin yet: [run Oxlint next to it](docs/biome.md).

## More

- [Contributing](CONTRIBUTING.md): `mise run check`. Issues and PRs are welcome.

---

<p align="center">
<a href="https://github.com/raydak-labs/eslint-plugin-pulumi/issues/new">Report a bug</a> · License: <a href="LICENSE">MIT</a><br>
<sub>These plugins are not affiliated with Pulumi.</sub>
</p>
