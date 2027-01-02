/**
 * テストの土台。Node 標準の node:test と node:assert だけで、これまで使っていた
 * describe / it / expect の書き方をそのまま使えるようにする（外部の依存はなし）。
 *
 * 使える照合は、このリポジトリのテストが実際に使うものだけに絞っている。
 */
import assert from "node:assert/strict";
import { before as nodeBefore, describe as nodeDescribe, it as nodeIt } from "node:test";
import { format, isDeepStrictEqual } from "node:util";

type Fn = () => void | Promise<void>;

/** it(名前, 本体, 制限時間ミリ秒) の形で、制限時間を node:test の指定に直す。 */
function withTimeout(timeout?: number) {
  return timeout === undefined ? {} : { timeout };
}

/** 表の行ごとに名前の %s・%i・%d・%j を埋めてテストを作る（vitest の it.each と同じ書き方）。 */
function each<Row>(rows: readonly Row[]) {
  return (name: string, fn: (...args: never[]) => void | Promise<void>, timeout?: number) => {
    const slots = name.match(/%[sdijo]/g)?.length ?? 0;
    for (const row of rows) {
      const args = (Array.isArray(row) ? row : [row]) as never[];
      const title = format(name.replaceAll("%i", "%d"), ...args.slice(0, slots));
      nodeIt(title, withTimeout(timeout), () => fn(...args));
    }
  };
}

export const it = Object.assign(
  (name: string, fn: Fn, timeout?: number) => nodeIt(name, withTimeout(timeout), fn),
  { each },
);

export const describe = Object.assign((name: string, fn: () => void) => nodeDescribe(name, fn), {
  /** 条件が成り立つときだけ飛ばす。 */
  skipIf: (skip: boolean) => (name: string, fn: () => void) => nodeDescribe(name, { skip }, fn),
});

export function before(fn: Fn, timeout?: number) {
  nodeBefore(fn, withTimeout(timeout));
}

/** 値が undefined の項目を取り除く（vitest の toEqual は undefined の項目を無視する）。 */
function dropUndefined(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(dropUndefined);
  if (
    value !== null &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = dropUndefined(v);
    return out;
  }
  return value;
}

/** expected の項目だけを actual から取り出す（toMatchObject 用）。 */
function pick(actual: unknown, expected: unknown): unknown {
  if (Array.isArray(expected) && Array.isArray(actual)) {
    return actual.length === expected.length ? actual.map((a, i) => pick(a, expected[i])) : actual;
  }
  if (
    expected !== null &&
    typeof expected === "object" &&
    actual !== null &&
    typeof actual === "object" &&
    !Array.isArray(actual)
  ) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(expected)) {
      if (k in actual) {
        out[k] = pick(
          (actual as Record<string, unknown>)[k],
          (expected as Record<string, unknown>)[k],
        );
      }
    }
    return out;
  }
  return actual;
}

function contains(actual: unknown, item: unknown): boolean {
  if (typeof actual === "string") return actual.includes(String(item));
  if (actual !== null && typeof actual === "object" && Symbol.iterator in actual) {
    for (const x of actual as Iterable<unknown>) if (Object.is(x, item)) return true;
    return false;
  }
  throw new TypeError(`toContain は文字列か配列に使う（受け取った値: ${format("%o", actual)}）`);
}

function lengthOf(actual: unknown): number {
  const n = (actual as { length?: unknown } | null | undefined)?.length;
  if (typeof n !== "number") throw new TypeError(`長さのない値: ${format("%o", actual)}`);
  return n;
}

function matchers(actual: unknown) {
  return {
    toBe(expected: unknown) {
      assert.strictEqual(actual, expected);
    },
    toEqual(expected: unknown) {
      assert.deepStrictEqual(dropUndefined(actual), dropUndefined(expected));
    },
    toMatchObject(expected: object) {
      assert.deepStrictEqual(pick(actual, expected), expected);
    },
    toContain(item: unknown) {
      assert.ok(
        contains(actual, item),
        `${format("%o", actual)} に ${format("%o", item)} が含まれない`,
      );
    },
    toHaveLength(n: number) {
      assert.equal(lengthOf(actual), n);
    },
    toBeGreaterThan(n: number) {
      assert.ok((actual as number) > n, `${actual} は ${n} より大きくない`);
    },
    toBeGreaterThanOrEqual(n: number) {
      assert.ok((actual as number) >= n, `${actual} は ${n} 以上ではない`);
    },
    toBeLessThan(n: number) {
      assert.ok((actual as number) < n, `${actual} は ${n} より小さくない`);
    },
    toBeLessThanOrEqual(n: number) {
      assert.ok((actual as number) <= n, `${actual} は ${n} 以下ではない`);
    },
    toMatch(pattern: RegExp | string) {
      assert.match(
        String(actual),
        typeof pattern === "string" ? new RegExp(escapeRegExp(pattern)) : pattern,
      );
    },
    toBeNull() {
      assert.equal(actual, null);
    },
    toBeUndefined() {
      assert.equal(actual, undefined);
    },
    toBeDefined() {
      assert.notEqual(actual, undefined);
    },
    /** 小数点以下 digits 桁まで等しい（vitest と同じく差が 10^-digits / 2 未満）。 */
    toBeCloseTo(expected: number, digits = 2) {
      const diff = Math.abs((actual as number) - expected);
      assert.ok(diff < 10 ** -digits / 2, `${actual} は ${expected} に近くない`);
    },
    /** 関数を呼んで例外が出ることを確かめる。正規表現・文字列・例外の種類で中身も確かめられる。 */
    toThrow(expected?: RegExp | string | (new (...args: never[]) => Error)) {
      if (typeof actual !== "function") throw new TypeError("toThrow には関数を渡す");
      if (expected === undefined) assert.throws(actual as () => unknown);
      else if (typeof expected === "string")
        assert.throws(actual as () => unknown, new RegExp(escapeRegExp(expected)));
      else assert.throws(actual as () => unknown, expected);
    },
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function negated(actual: unknown) {
  return {
    toBe(expected: unknown) {
      assert.ok(!Object.is(actual, expected), `${format("%o", actual)} であってはいけない`);
    },
    toEqual(expected: unknown) {
      assert.ok(
        !isDeepStrictEqual(dropUndefined(actual), dropUndefined(expected)),
        `${format("%o", actual)} と等しくてはいけない`,
      );
    },
    toContain(item: unknown) {
      assert.ok(
        !contains(actual, item),
        `${format("%o", actual)} に ${format("%o", item)} が含まれてはいけない`,
      );
    },
    toBeNull() {
      assert.notEqual(actual, null);
    },
  };
}

export function expect(actual: unknown) {
  return Object.assign(matchers(actual), { not: negated(actual) });
}
