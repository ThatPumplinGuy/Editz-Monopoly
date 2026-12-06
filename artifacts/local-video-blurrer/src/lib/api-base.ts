export const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, "") ?? "";

export function resolveApiUrl(path: string): string {
  const fallbackOrigin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
  return new URL(path, apiBaseUrl || fallbackOrigin).toString();
}
