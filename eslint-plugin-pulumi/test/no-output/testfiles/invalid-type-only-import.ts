import type * as pulumi from "@pulumi/pulumi";
import { output } from "@pulumi/pulumi";

const name: pulumi.Output<string> = output("name");

// `pulumi` is only imported as a type, so no fix is offered
export const value = `${name}`;
