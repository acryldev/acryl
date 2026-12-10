const scope = globalThis as unknown as Record<string, unknown>
if (scope.self === undefined) {
  Object.defineProperty(scope, 'self', { configurable: true, value: globalThis, writable: true })
}
