/**
 * Breakpoint resolution shared by `ResponsiveGridEngine` (`useResponsiveBreakpoint`,
 * `resolveResponsiveProjection`) and `the-grid-engine/timeline`. No React.
 */

/** Breakpoint names, widest min width first. */
export const sortBreakpointsDescending = <B extends string>(breakpoints: Readonly<Record<B, number>>): B[] =>
  (Object.keys(breakpoints) as B[]).toSorted((left, right) => breakpoints[right] - breakpoints[left]);

/**
 * The active breakpoint for a width: the widest one whose min width fits, else the
 * narrowest. Self-contained (the timeline module export inlines its source).
 */
export const resolveBreakpoint = <B extends string>(
  width: number,
  breakpoints: Readonly<Record<B, number>>,
  descending: readonly B[] = sortBreakpointsDescending(breakpoints),
): B => descending.find((name) => width >= breakpoints[name]) ?? descending[descending.length - 1];

/**
 * The breakpoint whose value applies at `breakpoint`: itself when it has a value, else
 * the closest larger breakpoint that has one, else the first one with a value from the
 * widest down. `descending` lists the breakpoints widest first.
 */
export function resolveBreakpointKey<B extends string>(
  values: Readonly<Partial<Record<B, unknown>>>,
  breakpoint: B,
  descending: readonly B[],
): B | undefined {
  const has = (name: B) => Object.hasOwn(values, name) && !!values[name];
  if (has(breakpoint)) return breakpoint;
  for (let index = descending.indexOf(breakpoint) - 1; index >= 0; index -= 1) {
    if (has(descending[index])) return descending[index];
  }
  return descending.find(has);
}
