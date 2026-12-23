/** Answers the rules' questions about one linted file, positions are the ranges passed by Oxlint. */
export type TypeInfo = {
  /**
   * Whether the type (alias) of the expression is the given type declared by `@pulumi/pulumi`,
   * so that types with the same name from other packages or the project itself are ignored.
   */
  isPulumiType(start: number, end: number, typeName: string): boolean;
  /**
   * Whether `pulumi` at the given location refers to the `@pulumi/pulumi` module
   * (e.g. `import * as pulumi from "@pulumi/pulumi"`), so `pulumi.interpolate` can be used there.
   */
  isPulumiNamespaceInScope(start: number, end: number): boolean;
};

export type TypeService = {
  /** Returns `undefined` if no type information is available for the file. */
  getTypeInfo(fileName: string, text: string): TypeInfo | undefined;
};

export const PULUMI_PACKAGE_PATH = /[\\/]@pulumi[\\/]pulumi[\\/]/;

/** The part of a syntax tree node which TypeScript 5, 6 and 7 have in common. */
type SyntaxNode<Node, SourceFile> = {
  readonly pos: number;
  readonly end: number;
  getStart(sourceFile: SourceFile): number;
  forEachChild(visitor: (node: Node) => void): void;
};

/**
 * Find the TypeScript node which covers exactly the given range
 * (the range of an ESTree node as passed by Oxlint).
 */
export function findNode<
  Node extends SyntaxNode<Node, SourceFile>,
  SourceFile extends Node,
>(sourceFile: SourceFile, start: number, end: number): Node | undefined {
  let found: Node | undefined;
  const visit = (node: Node) => {
    if (node.end < end || node.pos > start) {
      return;
    }
    if (node.end === end && node.getStart(sourceFile) === start) {
      // keep descending: the innermost node with that range is the expression itself
      found = node;
    }
    node.forEachChild(visit);
  };
  sourceFile.forEachChild(visit);
  return found;
}
