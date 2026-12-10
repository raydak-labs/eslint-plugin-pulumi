// a project's own types named like Pulumi's must not be reported
interface Output {
  toString(): string;
}
interface OutputInstance {
  toString(): string;
}

export function test(output: Output, outputInstance: OutputInstance) {
  return `${output} ${outputInstance}`;
}
