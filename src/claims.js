// The first three lots are permanent seeds. Districts and the plaza have no desk lot.
export function namedClaimUrl(id) {
  return /^p(?:00[4-9]|0[1-9]\d|1[0-3]\d|140)$/.test(id)
    ? 'https://loopfunder.com/help-build/common-ground?claim=' + id
    : null;
}


export function byline(handle) {
  if (!handle || handle === 'unknown') return 'Builder unavailable';
  if (handle === 'Loopfunder' || /^[~@]/.test(handle)) return handle;
  return '@' + handle;
}
