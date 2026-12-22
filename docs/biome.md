# Biome

There is no Biome plugin (yet). The rules need full TypeScript type information
(is this expression a Pulumi `Output`?), and Biome plugins (GritQL and the experimental JS
plugins) only get the syntax tree and scope information, no TypeScript types. A syntax-only version of the rules would produce false positives and misses.

Biome's own rule `nursery/noBaseToString` uses Biome's type inference, which catches some
outputs in template literals (e.g. explicitly typed ones). In our tests it missed `pulumi.output(...)`
results and outputs of resources from provider packages such as `@pulumi/aws`, so it is no replacement for the [Pulumi lint plugins](../README.md).

## Using the rules in a Biome project

Keep Biome for formatting and linting, and run Oxlint next to it with only the Pulumi rules:

```sh
npm install -D @raydak/oxlint-plugin-pulumi oxlint typescript
```

`.oxlintrc.json`, with Oxlint's default rules turned off so it does not overlap with Biome:

```json
{
  "categories": { "correctness": "off" },
  "jsPlugins": ["@raydak/oxlint-plugin-pulumi"],
  "rules": {
    "pulumi/no-output-in-template-literal": "error",
    "pulumi/no-output-instance-in-template-literal": "error"
  }
}
```

```json
{
  "scripts": {
    "lint": "biome lint && oxlint"
  }
}
```

Type errors themselves are still checked by `tsc --noEmit`, as in any Biome project.
