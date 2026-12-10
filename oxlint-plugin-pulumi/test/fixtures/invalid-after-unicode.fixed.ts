import * as pulumi from "@pulumi/pulumi";

// non-ASCII text before the template literal: 🚀 Grüße
const greeting = "Grüße 🚀";

export function test() {
  const fooOutput: pulumi.Output<string> = pulumi.output("foo");
  return pulumi.interpolate`${greeting} ${fooOutput}`;
}
