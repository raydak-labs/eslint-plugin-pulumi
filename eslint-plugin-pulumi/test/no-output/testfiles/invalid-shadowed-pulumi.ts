import * as pulumi from "@pulumi/pulumi";

const name: pulumi.Output<string> = pulumi.output("name");

// `pulumi` is shadowed here, so no fix is offered
export function test(pulumi: string) {
  return `${pulumi}-${name}`;
}
