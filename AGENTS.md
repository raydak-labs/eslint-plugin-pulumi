# eslint-plugin-pulumi

Two published lint plugins for Pulumi TypeScript code: `@raydak/eslint-plugin-pulumi` and `@raydak/oxlint-plugin-pulumi`. `test-playground/` is a sample consumer.

## Verify

`mise run check` green before every commit (run `pnpm install` first).

## Stack

Presets: https://github.com/BlackDark/agent-presets (aligned 2026-12-22; read `stack/core.md` or the relevant preset when choosing a new library/pattern or when asked to align with presets — bump the date after aligning; do not fetch during routine edits).
Deviations:
- ESLint instead of Biome in `eslint-plugin-pulumi/`: the package is an ESLint plugin and lints itself with it; `oxlint-plugin-pulumi/` uses Oxlint.
- semantic-release instead of release-please: publishes both packages from `main`.
- TypeScript stays below 7 (see `.github/renovate.json5`).

## Every change

Same PR, only what the change touches: tests for the changed behaviour, docs and README that describe it.

## Boundaries

- Never publish by hand. A push to `main` releases, so the commit type decides the version (`release.config.mjs`).
- `sudo`, system packages, global installs: the user runs them; ask with what and why.
- No `.github/FUNDING.yml`: ask first.

## Git

- Conventional Commits. One topic per PR.
