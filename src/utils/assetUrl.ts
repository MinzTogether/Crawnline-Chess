export function resolvePublicAssetUrl(assetPath: string, baseUrl?: string): string {
  const rawBase =
    baseUrl ??
    (typeof import.meta !== 'undefined' &&
    typeof (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL === 'string'
      ? (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env!.BASE_URL!
      : '/');

  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const cleanAsset = assetPath.replace(/^\/+/, '');
  return `${normalizedBase}${cleanAsset}`;
}
