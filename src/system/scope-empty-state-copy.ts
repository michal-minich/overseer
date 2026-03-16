export function resolveScopeEmptyState<TScope extends string, TState>(options: {
  scope: TScope;
  byScope: Partial<Record<TScope, TState>>;
  fallback: TState;
}): TState {
  return options.byScope[options.scope] ?? options.fallback;
}
