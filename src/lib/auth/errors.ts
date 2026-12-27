import type { Dict } from "@/lib/i18n";

export function mapAuthError(message: string | undefined, dict: Dict): string {
  const text = (message ?? "").toLowerCase();
  if (!text) return dict.authGenericError;
  if (
    text.includes("token has expired or is invalid") ||
    (text.includes("expired") && text.includes("invalid"))
  ) {
    return dict.authCodeWrongOrExpired;
  }
  if (text.includes("expired") || text.includes("otp_expired")) return dict.authCodeExpired;
  if (
    text.includes("invalid") &&
    (text.includes("otp") || text.includes("token") || text.includes("code"))
  ) {
    return dict.authCodeWrong;
  }
  if (text.includes("invalid login credentials") || text.includes("invalid credentials")) {
    return dict.authInvalidCredentials;
  }
  if (text.includes("email not confirmed")) return dict.authEmailNotConfirmed;
  if (text.includes("rate") || text.includes("too many") || text.includes("security purposes")) {
    return dict.authRateLimited;
  }
  if (text.includes("provider is not enabled") || text.includes("unsupported provider")) {
    return dict.authProviderDisabled;
  }
  if (text.includes("password")) return dict.authPasswordRejected;
  if (text.includes("network") || text.includes("fetch")) return dict.authNetworkError;
  return dict.authGenericError;
}

export function isExpiredCodeError(message: string | undefined): boolean {
  const text = (message ?? "").toLowerCase();
  return (text.includes("expired") || text.includes("otp_expired")) && !text.includes("invalid");
}
