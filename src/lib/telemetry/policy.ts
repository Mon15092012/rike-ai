/** Ring size is a policy constant, not a measured capacity. */
export const TELEMETRY_RING_MAX = 500;

/** Alert when this many error events sit in the ring. Policy, not an SLO. */
export const ALERT_ERROR_COUNT = 5;

/** Alert when in-flight chat streams reach this count. Policy, not an SLO. */
export const ALERT_QUEUE_DEPTH = 8;
