import ts from "typescript";
import { classicTypeService } from "./classic-type-service.js";
import { createNativeTypeService } from "./native-type-service.js";
import type { TypeInfo, TypeService } from "./type-info.js";

/**
 * Oxlint JS plugins do not get TypeScript type information (`parserServices` is empty),
 * so this plugin asks the TypeScript version installed in the project.
 */
let service: TypeService | undefined;

export function getTypeInfo(
  fileName: string,
  text: string,
): TypeInfo | undefined {
  // since TypeScript 7 the main entry point only exports the version
  service ??=
    typeof ts.createLanguageService === "function"
      ? classicTypeService
      : createNativeTypeService();
  return service.getTypeInfo(fileName, text);
}
