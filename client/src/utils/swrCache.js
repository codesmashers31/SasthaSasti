const CACHE_PREFIX = 'sastha_swr_';

export function readSwrCache(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key) || localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed ?? null;
  } catch {
    return null;
  }
}

export function writeSwrCache(key, data) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function removeSwrCache(key) {
  try {
    localStorage.removeItem(CACHE_PREFIX + key);
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}
