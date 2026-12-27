const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').trim();

/**
 * Normalized backend API origin (no trailing slash).
 * Empty in local development so relative `/api/...` paths use the Vite proxy.
 * Set `VITE_API_BASE_URL` on Vercel to point directly at the Render backend.
 */
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}
