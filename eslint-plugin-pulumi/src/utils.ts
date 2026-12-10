import { ESLintUtils } from "@typescript-eslint/utils";
import ts from "typescript";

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

/**
 * Whether `pulumi` at the given location refers to the `@pulumi/pulumi` module
 * (e.g. `import * as pulumi from "@pulumi/pulumi"`), so `pulumi.interpolate` can be used there.
 */
export function isPulumiNamespaceInScope(
  checker: ts.TypeChecker,
  location: ts.Node,
): boolean {
  // the innermost binding wins, so a shadowing local `pulumi` is found first
  const symbol = checker
    .getSymbolsInScope(location, ts.SymbolFlags.Value | ts.SymbolFlags.Alias)
    .find((s) => s.getName() === "pulumi");
  if (!symbol) {
    return false;
  }
  // `import type * as pulumi` has no runtime value, so `pulumi.interpolate` can't be used
  if (
    (symbol.declarations ?? []).some(ts.isTypeOnlyImportOrExportDeclaration)
  ) {
    return false;
  }
  const target =
    symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol;
  return (target.declarations ?? []).some(
    (declaration) =>
      ts.isSourceFile(declaration) &&
      PULUMI_PACKAGE_PATH.test(declaration.fileName),
  );
}
