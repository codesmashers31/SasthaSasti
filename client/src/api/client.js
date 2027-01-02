import axios from 'axios';

const resolveBaseUrl = () => {
  let url = (import.meta.env.VITE_API_BASE_URL || '/api').trim();
  url = url.replace(/\/+$/, '');
  if (url.startsWith('http') && !url.endsWith('/api')) {
    url = `${url}/api`;
  }
  return url;
};

const api = axios.create({
  baseURL: resolveBaseUrl(),
  headers: {
    'Content-Type': 'application/json',
  },
});

// High-speed In-Memory Cache & In-Flight Request Deduplication
const apiCache = new Map();
const inFlightRequests = new Map();
const DEFAULT_TTL_MS = 120000; // 2 minutes (auto-invalidated on mutations)

// Endpoints that are POST but read-only (do NOT invalidate cache)
const READ_ONLY_POST_PATHS = ['/products/scan'];

// Map mutating URL prefixes to related GET cache prefixes to invalidate
const INVALIDATION_GROUPS = {
  '/products': ['/products', '/dashboard', '/inventory', '/barcode'],
  '/categories': ['/categories', '/subcategories', '/products'],
  '/subcategories': ['/subcategories', '/categories', '/products'],
  '/suppliers': ['/suppliers', '/products', '/billing/supplier-invoices', '/dashboard'],
  '/billing/supplier-invoices': ['/billing/supplier-invoices', '/suppliers', '/accounts', '/dashboard'],
  '/billing/checkout': ['/products', '/billing/invoices', '/customers', '/accounts', '/dashboard', '/inventory'],
  '/billing/invoices': ['/billing/invoices', '/products', '/customers', '/accounts', '/dashboard', '/inventory'],
  '/customers': ['/customers', '/dashboard'],
  '/sales-returns': ['/sales-returns', '/products', '/billing/invoices', '/customers', '/accounts', '/dashboard'],
  '/purchases': ['/purchases', '/products', '/suppliers', '/inventory', '/dashboard'],
  '/inventory': ['/inventory', '/products', '/dashboard'],
  '/accounts': ['/accounts', '/payments', '/dashboard'],
  '/payments': ['/payments', '/accounts', '/customers', '/suppliers', '/dashboard'],
  '/expenses': ['/expenses', '/accounts', '/dashboard'],
  '/barcode': ['/barcode', '/products'],
  '/settings': ['/settings', '/barcode'],
  '/users': ['/users', '/roles'],
  '/roles': ['/roles', '/users'],
  '/departments': ['/departments'],
};

export const clearApiCache = (urlPrefix = null) => {
  if (!urlPrefix) {
    apiCache.clear();
    inFlightRequests.clear();
    return;
  }
  const match = Object.entries(INVALIDATION_GROUPS).find(([prefix]) => urlPrefix.startsWith(prefix));
  const prefixes = match ? match[1] : null;
  if (!prefixes) {
    apiCache.clear();
    return;
  }
  for (const key of apiCache.keys()) {
    if (prefixes.some((p) => key.startsWith(p))) {
      apiCache.delete(key);
    }
  }
  for (const key of inFlightRequests.keys()) {
    if (prefixes.some((p) => key.startsWith(p))) {
      inFlightRequests.delete(key);
    }
  }
};

const originalGet = api.get.bind(api);

api.get = (url, config = {}) => {
  // Allow bypassing cache if requested
  if (config.skipCache) {
    return originalGet(url, config);
  }

  const cacheKey = `${url}?${JSON.stringify(config.params || {})}`;
  const now = Date.now();

  // Return cached result if valid
  const cached = apiCache.get(cacheKey);
  if (cached && now - cached.timestamp < (config.ttl || DEFAULT_TTL_MS)) {
    return Promise.resolve(cached.data);
  }

  // Deduplicate in-flight requests to avoid concurrent duplicate network calls
  if (inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey);
  }

  const promise = originalGet(url, config)
    .then((data) => {
      apiCache.set(cacheKey, { timestamp: Date.now(), data });
      inFlightRequests.delete(cacheKey);
      return data;
    })
    .catch((err) => {
      inFlightRequests.delete(cacheKey);
      throw err;
    });

  inFlightRequests.set(cacheKey, promise);
  return promise;
};

// Scoped cache invalidation AFTER successful mutating requests (skipping read-only POSTs)
['post', 'put', 'patch', 'delete'].forEach((method) => {
  const originalMethod = api[method].bind(api);
  api[method] = async (url, ...args) => {
    const result = await originalMethod(url, ...args);
    const isReadOnlyPost = method === 'post' && READ_ONLY_POST_PATHS.some((p) => String(url).startsWith(p));
    if (!isReadOnlyPost) {
      clearApiCache(String(url));
    }
    return result;
  };
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const message = error.response?.data?.message || error.message || 'Something went wrong';
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(new Error(message));
  }
);

export default api;
