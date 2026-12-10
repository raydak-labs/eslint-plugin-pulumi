import { Output, output } from "@pulumi/pulumi";

const name: Output<string> = output("name");

// there is no `pulumi` namespace import, so no fix is offered
export const value = `${name}`;
