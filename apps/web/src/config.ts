const DEFAULT_DEV_API_BASE_URL = "http://127.0.0.1:4000";

export function getDefaultApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (envUrl !== undefined && envUrl.trim() !== "") {
    return envUrl.trim().replace(/\/+$/, "");
  }
  if (envUrl === "") {
    return "";
  }
  // In production (Vite build / hosted), default to same-origin relative URL
  if (import.meta.env.PROD) {
    return "";
  }
  return DEFAULT_DEV_API_BASE_URL;
}

export function normalizeBaseUrl(rawUrl: string | undefined): string {
  if (rawUrl === undefined) {
    return getDefaultApiBaseUrl();
  }
  const trimmed = rawUrl.trim();
  if (trimmed === "" || trimmed === "/") {
    return "";
  }
  return trimmed.replace(/\/+$/, "");
}

export const API_BASE_URL = getDefaultApiBaseUrl();

export function buildApiUrl(path: string, baseUrl: string = API_BASE_URL): string {
  const normalizedBase = normalizeBaseUrl(baseUrl);
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (!normalizedBase) {
    return normalizedPath;
  }
  return `${normalizedBase}${normalizedPath}`;
}
