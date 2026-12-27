export interface AiModel {
  id: string;
  slug: string;
  name: string;
  description: string;
  provider: string;
  enabled: boolean;
  isDefault: boolean;
  minPlanSlug: string;
  sortOrder: number;
}

export interface Plan {
  id: string;
  slug: string;
  name: string;
  description: string;
  priceMonthly: number;
  currency: string;
  rank: number;
  isActive: boolean;
}

export interface AppControl {
  maintenanceMode: boolean;
  signupEnabled: boolean;
  voiceEnabled: boolean;
  attachmentsEnabled: boolean;
  pasteImagesEnabled: boolean;
  maxAttachments: number;
  maxAttachmentMb: number;
  announcement: string;
}

export interface UserPlanInfo {
  planId: string;
  planSlug: string;
  planName: string;
  priceMonthly: number;
  currency: string;
  status: string;
  rank: number;
}

export interface BootstrapPayload {
  ready: boolean;
  control: AppControl;
  models: AiModel[];
  plans: Plan[];
  userPlan: UserPlanInfo | null;
}

export const DEFAULT_CONTROL: AppControl = {
  maintenanceMode: false,
  signupEnabled: true,
  voiceEnabled: true,
  attachmentsEnabled: true,
  pasteImagesEnabled: true,
  maxAttachments: 6,
  maxAttachmentMb: 10,
  announcement: "",
};

export const FALLBACK_MODELS: AiModel[] = [
  {
    id: "fallback-live",
    slug: "rike-live-1",
    name: "RIKE Live 1.0",
    description: "Default live model.",
    provider: "rike",
    enabled: true,
    isDefault: true,
    minPlanSlug: "free",
    sortOrder: 0,
  },
  {
    id: "fallback-fast",
    slug: "rike-fast",
    name: "RIKE Fast",
    description: "Shorter live replies.",
    provider: "rike",
    enabled: true,
    isDefault: false,
    minPlanSlug: "free",
    sortOrder: 1,
  },
];

export const FALLBACK_PLANS: Plan[] = [
  {
    id: "fallback-free",
    slug: "free",
    name: "Free",
    description: "",
    priceMonthly: 0,
    currency: "BDT",
    rank: 0,
    isActive: true,
  },
];
