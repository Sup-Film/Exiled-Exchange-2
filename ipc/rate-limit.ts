/**
 * Seconds the trade site tells us to stay away, 0 when it does not.
 * Docs: https://www.pathofexile.com/developer/docs/index#ratelimits
 */
export function restrictedSeconds(
  header: (name: string) => string | null | undefined,
): number {
  const rules = (header("x-rate-limit-rules") ?? "").split(",");
  const restrictions = rules
    .map((rule) => header(`x-rate-limit-${rule.trim().toLowerCase()}-state`))
    .flatMap((state) => (state ?? "").split(","))
    // hits:period:restricted
    .map((state) => state.split(":")[2]);

  return Math.max(
    ...[header("retry-after"), ...restrictions].map((s) => Number(s) || 0),
  );
}
