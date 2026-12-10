import { definePlugin } from "@oxlint/plugins";
import { rules } from "./rules/index.js";

const plugin = definePlugin({
  meta: {
    // rules are referenced as `pulumi/<rule-name>` in the Oxlint config
    name: "pulumi",
  },
  rules,
});

export default plugin;
