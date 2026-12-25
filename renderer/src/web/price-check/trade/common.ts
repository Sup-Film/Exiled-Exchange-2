import { shallowReactive } from "vue";
import type { ItemFilters, StatFilter } from "../filters/interfaces";
import { AppConfig } from "@/web/Config";
import { Host } from "@/web/background/IPC";
import { restrictedSeconds } from "@ipc/rate-limit";
import type { PriceCheckWidget } from "@/web/overlay/interfaces";
import { RateLimiter } from "./RateLimiter";
import { ParsedItem, ItemCategory } from "@/parser";
export { poeWebApi as getTradeEndpoint } from "@/web/Config";

export interface Account {
  name: string;
  lastCharacterName: string;
  online?: {
    status?: "afk";
  };
}

const CURRENCY_CONVERSION: [string, string][] = [
  ["greater-orb-of-transmutation", "G. transmute"],
  ["perfect-orb-of-transmutation", "P. transmute"],
  ["greater-orb-of-augmentation", "G. aug"],
  ["perfect-orb-of-augmentation", "P. aug"],
  ["greater-chaos-orb", "G. chaos"],
  ["perfect-chaos-orb", "P. chaos"],
  ["greater-regal-orb", "G. regal"],
  ["perfect-regal-orb", "P. regal"],
  ["greater-exalted-orb", "G. exalted"],
  ["perfect-exalted-orb", "P. exalted"],
];

export const CONVERT_CURRENCY: Record<string, string> =
  Object.fromEntries(CURRENCY_CONVERSION);

export const CONVERT_CURRENCY_REV: Record<string, string> = Object.fromEntries(
  CURRENCY_CONVERSION.map(([key, value]) => [value, key]),
);

export type TradeResponse<T> =
  | (T & { error?: null })
  | {
      error: {
        code: number;
        message: string;
      };
    };

export function apiToSatisfySearch(
  item: ParsedItem,
  stats: StatFilter[],
  filters: ItemFilters,
): "trade" | "bulk" {
  if (stats.some((s) => !s.disabled)) {
    return "trade";
  }

  if (filters.stackSize) {
    if (
      item.category === ItemCategory.DivinationCard ||
      item.category === ItemCategory.Map
    ) {
      return filters.stackSize.disabled ? "trade" : "bulk";
    }
  }

  return tradeTag(item) != null ? "bulk" : "trade";
}

export function tradeTag(item: ParsedItem): string | undefined {
  return item.info.tradeTag;
}

export const RATE_LIMIT_RULES = {
  SEARCH: shallowReactive(new Set([new RateLimiter(1, 5)])),
  EXCHANGE: shallowReactive(new Set([new RateLimiter(1, 5)])),
  FETCH: shallowReactive(new Set([new RateLimiter(1, 5)])),
  // WHISPER: shallowReactive(new Set([new RateLimiter(1, 5)])),
  // HISTORY: shallowReactive(new Set([new RateLimiter(1, 5)])),
};

export type TradePolicy = keyof typeof RATE_LIMIT_RULES;

/** When the trade site lifts its block of a policy, 0 if it is not blocked. */
export const BLOCKED_UNTIL = shallowReactive<Record<TradePolicy, number>>({
  SEARCH: 0,
  EXCHANGE: 0,
  FETCH: 0,
});

const MAX_SILENT_WAIT_MS = 10_000;

export class RateLimitError extends Error {
  constructor(millis: number) {
    super(`Retry after ${Math.ceil(millis / 1000)} seconds`);
  }
}

function millisBlocked(policy: TradePolicy) {
  return Math.max(BLOCKED_UNTIL[policy] - Date.now(), 0);
}

function block(policy: TradePolicy, millis: number) {
  if (millis <= millisBlocked(policy)) return;
  const until = Date.now() + millis;
  BLOCKED_UNTIL[policy] = until;
  setTimeout(() => {
    if (BLOCKED_UNTIL[policy] === until) BLOCKED_UNTIL[policy] = 0;
  }, millis);
}

/**
 * Sends one request to the trade site, unless it is blocked, would wait too
 * long for its turn, or is not needed anymore.
 */
export async function requestTrade<T>(
  policy: TradePolicy,
  url: string,
  init?: RequestInit,
  signal?: AbortSignal,
): Promise<T> {
  const limiters = RATE_LIMIT_RULES[policy];
  const giveUpAt = Date.now() + MAX_SILENT_WAIT_MS;

  await RateLimiter.waitMulti(limiters, () => {
    signal?.throwIfAborted();
    const millis = Math.max(
      millisBlocked(policy),
      RateLimiter.estimateTime(1, limiters),
    );
    if (millisBlocked(policy) || Date.now() + millis > giveUpAt) {
      throw new RateLimitError(millis);
    }
  });

  // `signal` is not passed on, an aborted request would still be counted
  const response = await Host.proxy(url, init);
  adjustRateLimits(limiters, response.headers);
  block(policy, restrictedSeconds((name) => response.headers.get(name)) * 1000);
  if (response.status === 429 && millisBlocked(policy)) {
    throw new RateLimitError(millisBlocked(policy));
  }

  const data = (await response.json()) as TradeResponse<T>;
  if (data.error) throw new Error(data.error.message);
  return data as T;
}

export function adjustRateLimits(
  clientLimits: Set<RateLimiter>,
  headers: Headers,
): void {
  if (!headers.has("x-rate-limit-rules")) return;

  const rules = headers.get("x-rate-limit-rules")!.split(",");

  _adjustRateLimits(
    clientLimits,
    rules.map((rule) => headers.get(`x-rate-limit-${rule}`)!).join(","),
    rules.map((rule) => headers.get(`x-rate-limit-${rule}-state`)!).join(","),
  );
}

function _adjustRateLimits(
  clientLimits: Set<RateLimiter>,
  limitStr: string,
  stateStr: string,
): void {
  /* eslint-disable @typescript-eslint/no-unused-expressions */
  const DEBUG = false;
  const DESYNC_FIX =
    AppConfig<PriceCheckWidget>("price-check")!.apiLatencySeconds;

  const limitRuleState = stateStr
    .split(",")
    .map((rule) => rule.split(":"))
    .map((rule) => Number(rule[0]));
  const limitRule = limitStr
    .split(",")
    .map((rule) => rule.split(":"))
    .map((rule, idx) => ({
      max: Number(rule[0]),
      window: Number(rule[1]) + DESYNC_FIX,
      state: limitRuleState[idx],
    }));

  // destroy
  for (const limit of clientLimits) {
    const isActive = limitRule.some((serverLimit) =>
      limit.isEqualLimit(serverLimit),
    );
    if (!isActive) {
      clientLimits.delete(limit);
      limit.destroy();
      DEBUG && console.log("Destroy", limit.toString());
    }
  }

  // compare client<>server state
  for (const limit of clientLimits) {
    const serverLimit = limitRule.find((serverLimit) =>
      limit.isEqualLimit(serverLimit),
    )!;
    const delta = serverLimit.state - limit.stack.length;

    if (delta === 0) {
      DEBUG && console.log("Limits are in sync");
    } else if (delta > 0) {
      DEBUG &&
        console.error(
          `Rate limit state on Server is greater by ${Math.abs(delta)}. Bursting to prevent rate limiting.`,
        );
      for (let i = 0; i < delta; ++i) {
        limit.borrow();
      }
    } else if (delta < 0) {
      DEBUG &&
        console.warn(
          `Rate limit state on Client is greater by ${Math.abs(delta)}`,
        );
    }
  }

  // add new
  serverLimits: for (const serverLimit of limitRule) {
    for (const limit of clientLimits) {
      if (limit.isEqualLimit(serverLimit)) continue serverLimits;
    }

    const rl = new RateLimiter(serverLimit.max, serverLimit.window);
    clientLimits.add(rl);
    DEBUG && console.log("Add", rl.toString());

    for (let i = 0; i < serverLimit.state; ++i) {
      rl.borrow();
    }
  }
}

/** Throws when any of these policies has no room for a request soon. */
export function preventQueueCreation(policies: TradePolicy[]) {
  const millis = Math.max(
    ...policies.flatMap((policy) => [
      millisBlocked(policy),
      RateLimiter.estimateTime(1, RATE_LIMIT_RULES[policy]),
    ]),
  );

  if (millis >= 1500) {
    throw new RateLimitError(millis);
  }
}
// Disable since this is export for tests
// eslint-disable-next-line @typescript-eslint/naming-convention
export const __testExports = {
  CURRENCY_CONVERSION,
};
