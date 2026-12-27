import type { AiModel, AppControl, Plan, UserPlanInfo } from "./types";
import { DEFAULT_CONTROL } from "./types";

function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function mapModel(row: Record<string, unknown>): AiModel {
  return {
    id: String(row.id ?? ""),
    slug: String(row.slug ?? ""),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    provider: String(row.provider ?? "rike"),
    enabled: Boolean(row.enabled),
    isDefault: Boolean(row.is_default),
    minPlanSlug: String(row.min_plan_slug ?? "free"),
    sortOrder: asNumber(row.sort_order),
  };
}

export function mapPlan(row: Record<string, unknown>): Plan {
  return {
    id: String(row.id ?? ""),
    slug: String(row.slug ?? ""),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    priceMonthly: asNumber(row.price_monthly),
    currency: String(row.currency ?? "BDT"),
    rank: asNumber(row.rank),
    isActive: Boolean(row.is_active),
  };
}

export function mapControl(row: Record<string, unknown> | null | undefined): AppControl {
  if (!row) return { ...DEFAULT_CONTROL };
  return {
    maintenanceMode: Boolean(row.maintenance_mode),
    signupEnabled: row.signup_enabled !== false,
    voiceEnabled: row.voice_enabled !== false,
    attachmentsEnabled: row.attachments_enabled !== false,
    pasteImagesEnabled: row.paste_images_enabled !== false,
    maxAttachments: asNumber(row.max_attachments, 6),
    maxAttachmentMb: asNumber(row.max_attachment_mb, 10),
    announcement: String(row.announcement ?? ""),
  };
}

export function mapUserPlan(
  row: Record<string, unknown> | null | undefined,
  plan: Plan | null,
): UserPlanInfo | null {
  if (!row || !plan) return null;
  return {
    planId: plan.id,
    planSlug: plan.slug,
    planName: plan.name,
    priceMonthly: plan.priceMonthly,
    currency: plan.currency,
    status: String(row.status ?? "active"),
    rank: plan.rank,
  };
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function planRankFor(slug: string, plans: Plan[]): number {
  return plans.find((plan) => plan.slug === slug)?.rank ?? 0;
}

export function modelsForPlan(models: AiModel[], planRank: number, plans: Plan[]): AiModel[] {
  return models
    .filter((model) => model.enabled && planRankFor(model.minPlanSlug, plans) <= planRank)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}
