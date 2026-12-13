import {
  invertHomepagePingTaskBindings,
  resolveHomepageMultiPingTaskIds,
  type HomepagePingTaskBindings,
} from "./pingTasks";
import type { ResolvedThemeSettings } from "./themeSettings";

export type LatencySettings = Pick<
  ResolvedThemeSettings,
  | "showLatency"
  | "homepagePingBindings"
  | "enableHomepageMultiPing"
  | "homepageMultiPingTaskIds"
  | "homepageMultiPingNodeTaskIds"
>;

export interface LatencySource {
  configured: boolean;
  /** True only when inheriting the first matrix line for an unbound node. */
  multi: boolean;
  taskId: number | null;
}

const NOT_CONFIGURED: LatencySource = { configured: false, multi: false, taskId: null };

/** Select by configuration, never by which probes happen to have samples. */
export function resolveLatencySource(uuid: string, settings: LatencySettings): LatencySource {
  if (!uuid || !settings.showLatency) return NOT_CONFIGURED;
  const bound = invertHomepagePingTaskBindings(settings.homepagePingBindings).get(uuid);
  if (bound != null) return { configured: true, multi: false, taskId: bound };
  if (!settings.enableHomepageMultiPing) return NOT_CONFIGURED;
  const [first] = resolveHomepageMultiPingTaskIds(
    uuid,
    settings.homepageMultiPingTaskIds,
    settings.homepageMultiPingNodeTaskIds,
  );
  return first == null ? NOT_CONFIGURED : { configured: true, multi: true, taskId: first };
}

/** Send each card/table task once, with just the nodes that display it. */
export function resolveSummaryPingBindings(
  uuids: readonly string[],
  settings: LatencySettings,
): HomepagePingTaskBindings {
  const bindings: HomepagePingTaskBindings = {};
  for (const uuid of uuids) {
    const { taskId } = resolveLatencySource(uuid, settings);
    if (taskId != null) (bindings[taskId] ??= []).push(uuid);
  }
  return bindings;
}
