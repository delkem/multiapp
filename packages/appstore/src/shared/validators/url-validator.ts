const hasProtocol = (value: string, protocols: string[]) => {
  try {
    return protocols.includes(new URL(value).protocol);
  } catch (_) {
    return false;
  }
};

/**
 * A web page URL. Custom apps must start on one: Station refuses any other
 * scheme, see `packages/app/manifests/validate-private.ts`.
 */
export function isValidUrl(value: string) {
  return hasProtocol(value, ['http:', 'https:']);
}

/**
 * A URL usable as a custom app logo: a web image or an inline `data:image/` one,
 * see `packages/app/manifests/validate-private.ts`.
 */
export function isValidLogoUrl(value: string) {
  return isValidUrl(value) || (typeof value === 'string' && value.startsWith('data:image/'));
}
