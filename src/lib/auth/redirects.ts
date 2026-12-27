/** Accept only same-origin absolute paths for post-auth navigation. */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/";
  }
  if (/[\u0000-\u001f\u007f]/.test(value)) return "/";
  return value;
}
