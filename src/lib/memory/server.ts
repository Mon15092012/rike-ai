import { missingTable } from "@/lib/admin/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSupabaseSecretKey } from "@/lib/supabase/env";
import type { MemoryItem, Settings } from "@/lib/types";
import { normalizeMemoryItem, normalizeSettings } from "./records";

export function memoryAdmin() {
  if (!getSupabaseSecretKey()) return null;
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

export function mapMemoryRow(row: Record<string, unknown>): MemoryItem | null {
  return normalizeMemoryItem({
    id: row.id,
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    provenanceSource: row.provenance_source,
    confidence: row.confidence,
    consent: row.consent,
    sensitiveCategory: row.sensitive_category,
    lawfulBasis: row.lawful_basis,
  });
}

export function mapPreferenceRow(row: Record<string, unknown> | null): Settings {
  if (!row) return normalizeSettings({});
  return normalizeSettings({
    language: row.language,
    theme: row.theme,
    userName: row.user_name,
    responseStyle: row.response_style,
    modelSlug: row.model_slug,
    reduceMotion: row.reduce_motion,
    highContrast: row.high_contrast,
  });
}

export function memoryTableMissing(error: { code?: string; message?: string } | null): boolean {
  return missingTable(error);
}
