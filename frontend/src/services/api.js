import axios from 'axios';

export const BACKEND_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? 'https://hanuman-label-design.onrender.com' : '');

export function resolveAssetUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return url;
  return BACKEND_URL ? `${BACKEND_URL}${url.startsWith('/') ? url : `/${url}`}` : url;
}

const api = axios.create({
  baseURL: BACKEND_URL ? `${BACKEND_URL}/api` : '/api'
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('threadstock_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !window.location.pathname.includes('/login')) {
      localStorage.removeItem('threadstock_token');
      localStorage.removeItem('threadstock_user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export default api;
