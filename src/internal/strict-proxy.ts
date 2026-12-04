/**
 * @file
 *
 * Strict proxy for mock objects.
 *
 * Wraps an object in a `Proxy` that throws a descriptive error when any
 * unmocked property is accessed, instead of silently returning `undefined`.
 *
 * - Idempotent (double-wrapping is a no-op).
 * - Passthrough for well-known props (`then`, `toJSON`, `Symbol.iterator`, etc.).
 * - Class-name-aware error messages for class instances.
 * - Recursive proxying of nested plain objects (for partial mocks only).
 *
 * Overloads:
 * 1. `strictProxy(value, MockClass)` — `fromOriginalTypeN__`: infers T from
 *    MockClass.prototype, overlays `__` methods via proxy.
 * 2. `strictProxy(value: T)` — constructors: infers T from argument.
 * 3. `strictProxy<T>(partial)` — test mocking: typed via `PartialDeep<T>`.
 * 4. `strictProxy<T>(value)` — `asOriginalTypeN__`: explicit T, unchecked.
 */
import type { PartialDeep } from 'type-fest';

import { ensureGenericObject } from './type-guards.ts';

const STRICT_PROXY_TARGET_SYMBOL = Symbol.for('strictProxyTarget');

/**
 * The markers `@vitest/pretty-format`'s Immutable.js serializer duck-types on.
 *
 * Enumerated in full rather than by prefix, because the check is an exact property read per marker and a
 * missing one throws exactly like the others.
 */
const IMMUTABLE_MARKERS = [
  '@@__IMMUTABLE_ITERABLE__@@',
  '@@__IMMUTABLE_KEYED__@@',
  '@@__IMMUTABLE_LIST__@@',
  '@@__IMMUTABLE_MAP__@@',
  '@@__IMMUTABLE_ORDERED__@@',
  '@@__IMMUTABLE_RECORD__@@',
  '@@__IMMUTABLE_SEQ__@@',
  '@@__IMMUTABLE_SET__@@',
  '@@__IMMUTABLE_STACK__@@'
];

/**
 * Properties that must yield rather than throw, because test tooling duck-types on them.
 *
 * `@vitest/pretty-format` picks a serializer by probing `$$typeof`, then `nodeType` and `tagName`, then
 * the Immutable.js markers; the matchers probe `asymmetricMatch` and `_isMockFunction`. None belongs to
 * an Obsidian API, and every one is read while RENDERING a value — so throwing there replaces a failing
 * assertion's diff with `Property "$$typeof" is not mocked in TFile`, hiding what actually differed.
 */
const PASSTHROUGH_PROPS = new Set<string | symbol>([
  '_isMockFunction',
  '$$typeof',
  'asymmetricMatch',
  ...IMMUTABLE_MARKERS,
  'nodeType',
  Symbol.iterator,
  Symbol.toPrimitive,
  Symbol.toStringTag,
  'tagName',
  'then',
  'toJSON'
]);

type MockClassLike<T> = MockClassPrototypeRef<T> & MockClassRef;

interface MockClassPrototypeRef<T> {
  readonly prototype: T;
}

interface MockClassRef {
  readonly name: string;
  readonly prototype: object;
}

/**
 * Unwraps a strict proxy, giving access to the underlying object without the throwing property checks.
 *
 * @typeParam T - The value's type.
 * @param $object - A value that may be a strict proxy.
 * @returns The object the proxy wraps, or `$object` itself when it is not a strict proxy or not an object.
 */
export function bypassStrictProxy<T>($object: T): T {
  if (!isObjectLike($object)) {
    return $object;
  }
  // eslint-disable-next-line unicorn/no-computed-property-existence-check -- `in` walks the PROTOTYPE CHAIN, which is the point here; `Object.hasOwn` only sees own properties and would change what this checks.
  return (STRICT_PROXY_TARGET_SYMBOL in $object) ? ($object[STRICT_PROXY_TARGET_SYMBOL] as T) : $object;
}
// eslint-disable-next-line @typescript-eslint/unified-signatures -- This overload infers T from mockClass; the `unknown` overload below requires explicit T. Cannot be combined.
export function strictProxy<T>(value: unknown, mockClass: MockClassLike<T>): T;
export function strictProxy<T extends object>(value: T): T;
export function strictProxy<T>(value: PartialDeep<T>): T;
// eslint-disable-next-line @typescript-eslint/unified-signatures, @typescript-eslint/no-unnecessary-type-parameters -- PartialDeep<T> above gives type safety for test partial mocks; this overload accepts explicit T with unchecked value for cross-type casts.
export function strictProxy<T>(value: unknown): T;
/**
 * Wraps an object in a proxy that throws a descriptive error when an unmocked property is read, instead of returning
 * `undefined`. Wrapping is idempotent, non-objects are returned as they are, and the overloads above only differ in
 * how `T` is inferred.
 *
 * @typeParam T - The type the result is viewed as.
 * @param value - The object to wrap. The proxy is marked on the object itself, so wrapping it again returns it
 * unchanged.
 * @param mockClass - The mock class whose `__` members are overlaid on a value that lacks them, as
 * `fromOriginalType__` needs; its name also appears in error messages.
 * @returns The proxy, typed as `T`.
 */
export function strictProxy<T>(value: unknown, mockClass?: MockClassRef): T {
  return wrapProxy<T>(value, mockClass);
}

function isObjectLike(value: unknown): value is object {
  return value !== null && typeof value === 'object';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- T provides return type inference at call sites.
function wrapProxy<T>(value: unknown, mockClass?: MockClassRef): T {
  if (!isObjectLike(value)) {
    return value as T;
  }

  // eslint-disable-next-line unicorn/no-computed-property-existence-check -- `in` walks the PROTOTYPE CHAIN, which is the point here; `Object.hasOwn` only sees own properties and would change what this checks.
  if (STRICT_PROXY_TARGET_SYMBOL in value) {
    return value as T;
  }
  Object.defineProperty(value, STRICT_PROXY_TARGET_SYMBOL, { value });

  const isClass = !isPlainObject(value);
  const className = mockClass?.name ?? (isClass ? value.constructor.name : '');
  const mockPrototype = mockClass ? ensureGenericObject(mockClass.prototype) : null;
  // Keyed by the value rather than by the property, so a getter or a reassigned property never reads stale.
  const proxiedChildren = isClass ? null : new WeakMap<object, unknown>();

  return new Proxy(value, {
    get(target, property, receiver): unknown {
      // 1. Own properties and prototype chain of the original object
      // eslint-disable-next-line unicorn/no-computed-property-existence-check -- `in` walks the PROTOTYPE CHAIN, which is the point here; `Object.hasOwn` only sees own properties and would change what this checks.
      if (property in target) {
        const $value: unknown = Reflect.get(target, property, receiver);
        if (!proxiedChildren || !isPlainObject($value)) {
          return $value;
        }

        if (proxiedChildren.has($value)) {
          return proxiedChildren.get($value);
        }

        const result = wrapProxy<unknown>($value);
        proxiedChildren.set($value, result);
        return result;
      }

      // 2. Mock prototype chain (for __ methods on fromOriginalType)
      // eslint-disable-next-line unicorn/no-computed-property-existence-check -- `in` walks the PROTOTYPE CHAIN, which is the point here; `Object.hasOwn` only sees own properties and would change what this checks.
      if (mockPrototype && typeof property === 'string' && property.endsWith('__') && property in mockPrototype) {
        const $value: unknown = mockPrototype[property];
        return typeof $value === 'function' ? $value.bind(receiver) : $value;
      }

      // 3. Passthrough props (symbols, then, toJSON, etc.)
      if (typeof property === 'symbol' || PASSTHROUGH_PROPS.has(property)) {
        return Reflect.get(target, property, receiver);
      }

      throw new Error(`Property "${property}" is not mocked in ${className}. To override, assign a value first: mock.${property} = ...`);
    }
  }) as T;
}
