import type { Context, ESTree, Rule, Visitor } from "@oxlint/plugins";
import {
  findTsNode,
  getTypeInfo,
  isPulumiNamespaceInScope,
  isPulumiType,
} from "../type-service.js";

type TemplateLiteralRuleOptions = {
  description: string;
  message: string;
  /** name of the Pulumi type (alias) which must not be used in template literals */
  typeName: string;
};

/**
 * Same detection as the ESLint plugin: an untagged template literal with an
 * expression whose type (alias) is the given Pulumi type is reported, and fixed
 * by prefixing it with `pulumi.interpolate`.
 */
export function createTemplateLiteralRule({
  description,
  message,
  typeName,
}: TemplateLiteralRuleOptions): Rule {
  return {
    meta: {
      type: "problem",
      docs: { description, recommended: true },
      fixable: "code",
      messages: { [typeName]: message },
      schema: [],
    },
    create(context: Context): Visitor {
      // only look up types if the file contains template literals at all
      if (!context.sourceCode.text.includes("`")) {
        return {};
      }
      let typeInfo: ReturnType<typeof getTypeInfo> | null = null;

      return {
        TemplateLiteral(node: ESTree.TemplateLiteral) {
          if (node.expressions.length === 0) {
            return;
          }
          if (node.parent?.type === "TaggedTemplateExpression") {
            return;
          }

          typeInfo ??= getTypeInfo(context.filename, context.sourceCode.text);
          if (!typeInfo) {
            return;
          }
          const { checker, sourceFile } = typeInfo;

          const hasMatchingExpression = node.expressions.some((expression) => {
            const [start, end] = expression.range;
            const tsNode = findTsNode(sourceFile, start, end);
            if (!tsNode) {
              return false;
            }
            return isPulumiType(checker.getTypeAtLocation(tsNode), typeName);
          });

          if (hasMatchingExpression) {
            // only fix if `pulumi` refers to the Pulumi import here (it may be missing or shadowed)
            const templateNode = findTsNode(sourceFile, ...node.range);
            const canFix =
              templateNode !== undefined &&
              isPulumiNamespaceInScope(checker, templateNode);
            context.report({
              node,
              messageId: typeName,
              ...(canFix && {
                fix: (fixer) =>
                  fixer.replaceText(
                    node,
                    `pulumi.interpolate${context.sourceCode.getText(node)}`,
                  ),
              }),
            });
          }
        },
      };
    },
  };
}
