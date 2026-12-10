import { build } from "tsdown";

// the tests run the real oxlint binary which loads the built plugin from `dist/`
export default async function setup() {
  await build({
    config: new URL("../tsdown.config.ts", import.meta.url).pathname,
    logLevel: "warn",
  });
}
