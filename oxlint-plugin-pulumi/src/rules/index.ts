import { createTemplateLiteralRule } from "./create-template-literal-rule.js";

export const rules = {
  "no-output-in-template-literal": createTemplateLiteralRule({
    description: "Disallow usage of Pulumi Outputs in template literals",
    message:
      "Pulumi Outputs cannot be used directly in template literals. Use `pulumi.interpolate` or `.apply` instead.",
    typeName: "Output",
  }),
  "no-output-instance-in-template-literal": createTemplateLiteralRule({
    description: "Disallow usage of Pulumi OutputInstance in template literals",
    message:
      "Pulumi Output Instances cannot be used directly in template literals. Use `pulumi.interpolate` or `.apply` instead.",
    typeName: "OutputInstance",
  }),
};
