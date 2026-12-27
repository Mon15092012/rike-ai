import type { AllowedMediaType, ExtractStatus, ScanStatus } from "./policy";

export interface AttachmentRecord {
  id: string;
  userId: string;
  fileName: string;
  mediaType: AllowedMediaType;
  byteSize: number;
  sha256: string;
  scanStatus: ScanStatus;
  scanner: string;
  extractStatus: ExtractStatus;
  extractedText: string;
  createdAt: string;
  expiresAt: string;
}

export interface PublicAttachment {
  id: string;
  fileName: string;
  mediaType: AllowedMediaType;
  byteSize: number;
  sha256: string;
  scanStatus: ScanStatus;
  extractStatus: ExtractStatus;
  createdAt: string;
  expiresAt: string;
}

export function toPublicAttachment(record: AttachmentRecord): PublicAttachment {
  return {
    id: record.id,
    fileName: record.fileName,
    mediaType: record.mediaType,
    byteSize: record.byteSize,
    sha256: record.sha256,
    scanStatus: record.scanStatus,
    extractStatus: record.extractStatus,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
  };
}
