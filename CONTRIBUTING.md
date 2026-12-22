# Contributing

```sh
pnpm install
mise run check
```

## Test playground

The subproject [test-playground](test-playground/) contains a minimal Pulumi project setup to test the plugins
(`pnpm lint` for ESLint, `pnpm lint:oxlint` for Oxlint).
It depends on the local version of the plugins so a `pnpm build` is required in the plugin directories before testing it in the playground.

A push to `main` with releasable commits publishes both packages, and the commit types decide the version.
