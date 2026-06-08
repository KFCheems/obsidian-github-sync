declare module 'node-diff3' {
  export interface MergeResult {
    conflict: boolean;
    result: string[];
  }
  export interface MergeOptions {
    excludeFalseConflicts?: boolean;
    stringSeparator?: string | RegExp;
    label?: { a?: string; o?: string; b?: string };
  }
  export function merge(
    a: string | string[],
    o: string | string[],
    b: string | string[],
    options?: MergeOptions,
  ): MergeResult;
}
