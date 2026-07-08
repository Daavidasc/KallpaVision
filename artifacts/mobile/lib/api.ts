export function getApiUrl(path: string) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const apiUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");

  if (apiUrl) {
    return `${apiUrl}${normalizedPath}`;
  }

  const domain = process.env.EXPO_PUBLIC_DOMAIN;

  if (domain) {
    return `https://${domain}/api${normalizedPath}`;
  }

  return `/api${normalizedPath}`;
}
