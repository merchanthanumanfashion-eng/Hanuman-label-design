import axios from 'axios';

export const BACKEND_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? 'https://hanuman-label-design.onrender.com' : '');

export function resolveAssetUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return url;
  return BACKEND_URL ? `${BACKEND_URL}${url.startsWith('/') ? url : `/${url}`}` : url;
}

export function optimizeCloudinaryUrl(url, width = 400) {
  const resolved = resolveAssetUrl(url);
  if (!resolved) return '';
  if (resolved.includes('res.cloudinary.com') && resolved.includes('/upload/')) {
    if (resolved.includes('/upload/f_auto,q_auto')) return resolved;
    return resolved.replace('/upload/', `/upload/f_auto,q_auto,w_${width}/`);
  }
  return resolved;
}

const api = axios.create({
  baseURL: BACKEND_URL ? `${BACKEND_URL}/api` : '/api'
});

const pendingTimers = new Map();
const slowRequests = new Set();
let reqSeq = 0;

function emitWakingState() {
  window.dispatchEvent(new CustomEvent('threadstock:waking', { detail: slowRequests.size > 0 }));
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('threadstock_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const id = ++reqSeq;
  config._reqId = id;
  const timer = setTimeout(() => {
    slowRequests.add(id);
    emitWakingState();
  }, 3000);
  pendingTimers.set(id, timer);
  return config;
});

function clearReqTimer(config) {
  const id = config?._reqId;
  if (!id) return;
  const timer = pendingTimers.get(id);
  if (timer) {
    clearTimeout(timer);
    pendingTimers.delete(id);
  }
  if (slowRequests.delete(id)) {
    emitWakingState();
  }
}

api.interceptors.response.use(
  (res) => {
    clearReqTimer(res.config);
    return res;
  },
  (err) => {
    clearReqTimer(err.config);
    if (err.response?.status === 401 && !window.location.pathname.includes('/login')) {
      localStorage.removeItem('threadstock_token');
      localStorage.removeItem('threadstock_user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

const getCache = new Map();
const inFlightCache = new Map();

export async function cachedGet(url, ttlMs = 5 * 60 * 1000) {
  const now = Date.now();
  const hit = getCache.get(url);
  if (hit && now - hit.ts < ttlMs) {
    return hit.data;
  }
  if (inFlightCache.has(url)) {
    return inFlightCache.get(url);
  }
  const promise = api
    .get(url)
    .then((res) => {
      getCache.set(url, { ts: Date.now(), data: res.data });
      return res.data;
    })
    .finally(() => {
      inFlightCache.delete(url);
    });
  inFlightCache.set(url, promise);
  return promise;
}

export default api;
