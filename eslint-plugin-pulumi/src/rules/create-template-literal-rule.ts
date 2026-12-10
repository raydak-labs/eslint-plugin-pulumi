import { AST_NODE_TYPES, ESLintUtils } from "@typescript-eslint/utils";
import { RuleContext, RuleListener } from "@typescript-eslint/utils/ts-eslint";
import { isPulumiNamespaceInScope, isPulumiType } from "../utils.js";

export function createTemplateLiteralRule<TMessageId extends string>(
  context: Readonly<RuleContext<TMessageId, []>>,
  messageId: TMessageId,
  expectedTypeName: string,
): RuleListener {
  const parserServices = ESLintUtils.getParserServices(context);
  const typeChecker = parserServices.program.getTypeChecker();

  return {
    TemplateLiteral(node) {
      // ignore empty template literals
      if (!node.expressions) {
        return;
      }

      // ignore tagged template literals
      if (node.parent.type === AST_NODE_TYPES.TaggedTemplateExpression) {
        return;
      }

      const hasOutputExpressions = node.expressions.some((expression) => {
        const tsNode = parserServices.esTreeNodeToTSNodeMap.get(expression);
        const tsType = typeChecker.getTypeAtLocation(tsNode);
        return isPulumiType(tsType, expectedTypeName);
      });

      if (hasOutputExpressions) {
        // only fix if `pulumi` refers to the Pulumi import here (it may be missing or shadowed)
        const canFix = isPulumiNamespaceInScope(
          typeChecker,
          parserServices.esTreeNodeToTSNodeMap.get(node),
        );
        context.report({
          node,
          messageId,
          fix: canFix
            ? (fixer) =>
                fixer.replaceText(
                  node,
                  `pulumi.interpolate${context.sourceCode.getText(node)}`,
                )
            : null,
        });
      }
    },
  };
}
