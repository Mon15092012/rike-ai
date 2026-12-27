export type SocialProvider = "google" | "github" | "apple" | "azure";

export const SOCIAL_PROVIDERS: {
  id: SocialProvider;
  labelKey: "authGoogle" | "authGithub" | "authApple" | "authMicrosoft";
}[] = [
  { id: "google", labelKey: "authGoogle" },
  { id: "github", labelKey: "authGithub" },
  { id: "apple", labelKey: "authApple" },
  { id: "azure", labelKey: "authMicrosoft" },
];

export function providerLabel(
  provider: string,
  dict: {
    authGoogle: string;
    authGithub: string;
    authApple: string;
    authMicrosoft: string;
    authEmail: string;
  },
): string {
  if (provider === "google") return dict.authGoogle;
  if (provider === "github") return dict.authGithub;
  if (provider === "apple") return dict.authApple;
  if (provider === "azure") return dict.authMicrosoft;
  if (provider === "email") return dict.authEmail;
  return provider;
}

export function siteOrigin() {
  if (typeof window === "undefined") return "";
  return window.location.origin;
}
