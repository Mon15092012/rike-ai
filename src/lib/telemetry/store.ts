import { TELEMETRY_RING_MAX } from "./policy";
import type { ChatMetricEvent } from "./types";

const events: ChatMetricEvent[] = [];
let queueDepth = 0;

export function resetTelemetryStore(): void {
  events.length = 0;
  queueDepth = 0;
}

export function beginChatStream(): void {
  queueDepth += 1;
}

export function endChatStream(): void {
  queueDepth = Math.max(0, queueDepth - 1);
}

export function currentQueueDepth(): number {
  return queueDepth;
}

export function pushChatEvent(event: ChatMetricEvent): void {
  events.push(event);
  if (events.length > TELEMETRY_RING_MAX) {
    events.splice(0, events.length - TELEMETRY_RING_MAX);
  }
}

export function listChatEvents(): ChatMetricEvent[] {
  return events.slice();
}
