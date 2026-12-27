import type { ScanStatus } from "./policy";

export interface ScanInput {
  bytes: Uint8Array;
  fileName: string;
  mediaType: string;
}

export interface ScanResult {
  status: ScanStatus;
  scanner: string;
}

export type MalwareScanner = (input: ScanInput) => Promise<ScanResult>;

/** Integration point. No scanner is configured in this step. */
export const defaultMalwareScanner: MalwareScanner = async () => ({
  status: "not_configured",
  scanner: "none",
});
