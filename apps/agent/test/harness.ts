import assert from 'node:assert/strict';

export type TestCase = { name: string; run: () => void | Promise<void> };
export function expect(cond: unknown, msg?: string): void { assert.ok(cond, msg); }
export { assert };
