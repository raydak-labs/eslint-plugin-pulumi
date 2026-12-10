import { ESLintUtils } from "@typescript-eslint/utils";
import type ts from "typescript";

export type RuleOptions = {
  description: string;
  recommended?: boolean;
  requiresTypeChecking?: boolean;
};

// TODO: check this parameter and the options
export const createRule = ESLintUtils.RuleCreator<RuleOptions>((name) => name);

const PULUMI_PACKAGE_PATH = /[\\/]@pulumi[\\/]pulumi[\\/]/;

/**
 * Whether the type (alias) is the given type declared by `@pulumi/pulumi`,
 * so that types with the same name from other packages or the project itself are ignored.
 */
export function isPulumiType(type: ts.Type, typeName: string): boolean {
  const symbol = type.aliasSymbol ?? type.symbol;
  if (symbol?.getName() !== typeName) {
    return false;
  }
  return (symbol.declarations ?? []).some((declaration) =>
    PULUMI_PACKAGE_PATH.test(declaration.getSourceFile().fileName),
  );
}
