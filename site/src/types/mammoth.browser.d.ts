/**
 * The prebuilt browser bundle has no shipped types (mammoth's `types` field only
 * covers the Node entry point). We only ever call `extractRawText`, so declare
 * just that.
 */
declare module "mammoth/mammoth.browser" {
  export function extractRawText(input: {
    arrayBuffer: ArrayBuffer;
  }): Promise<{ value: string; messages: unknown[] }>;
}
