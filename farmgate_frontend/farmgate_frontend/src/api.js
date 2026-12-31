import axios from 'axios';

const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000/api',
  withCredentials: true,
});

const mediaBase = (import.meta.env.VITE_API_URL || 'http://localhost:8000/api').replace(/\/api\/?$/, '');
let csrfToken = '';
let csrfRequest = null;
let refreshRequest = null;
const SAFE_METHODS = new Set(['get', 'head', 'options']);
const AUTH_FLOW_PATHS = [
  '/auth/csrf/',
  '/auth/login/',
  '/auth/register/',
  '/auth/google/',
  '/auth/farmer/send-otp/',
  '/auth/farmer/verify-otp/',
  '/auth/token/refresh/',
  '/auth/logout/',
];

export function resolveMediaUrl(url) {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const path = url.startsWith('/') ? url : `/${url}`;
  return `${mediaBase}${path}`;
}

API.interceptors.request.use(async config => {
  const method = (config.method || 'get').toLowerCase();
  if (!SAFE_METHODS.has(method)) {
    if (!csrfToken) {
      if (!csrfRequest) {
        csrfRequest = API.get('/auth/csrf/')
          .then(response => { csrfToken = response.data.csrfToken; })
          .finally(() => { csrfRequest = null; });
      }
      await csrfRequest;
    }
    config.headers['X-CSRFToken'] = csrfToken;
  }
  return config;
});

API.interceptors.response.use(
  response => response,
  error => {
    const originalRequest = error.config;
    const shouldRefresh = error.response?.status === 401
      && originalRequest
      && !originalRequest._retry
      && !AUTH_FLOW_PATHS.some(path => originalRequest.url?.includes(path));
    if (shouldRefresh) {
      originalRequest._retry = true;
      if (!refreshRequest) {
        refreshRequest = API.post('/auth/token/refresh/')
          .finally(() => { refreshRequest = null; });
      }
      return refreshRequest
        .then(() => API(originalRequest))
        .catch(refreshError => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('auth:expired'));
          }
          return Promise.reject(refreshError);
        });
    }

    if (error.response?.status === 429) {
      const retryAfter = error.response.data?.retry_after_seconds;
      const message = retryAfter
        ? `Too many requests. Please wait ${retryAfter} seconds and try again.`
        : 'Too many requests. Please try again later.';
      error.message = message;
    } else if (error.response) {
      console.error('API response error:', error.response.status, error.response.data);
    } else {
      console.error('API error:', error.message);
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  logout: () => API.post('/auth/logout/'),
  register: (data) => API.post('/auth/register/', data),
  sendFarmerOTP: (data) => API.post('/auth/farmer/send-otp/', data),
  verifyFarmerOTP: (data) => API.post('/auth/farmer/verify-otp/', data),
  login: (data) => API.post('/auth/login/', data),
  loginWithGoogle: (credential) => API.post('/auth/google/', { credential }),
  getProfile: () => API.get('/auth/profile/'),
  updateProfile: (data) => API.patch('/auth/profile/', data),
  getFarmers: () => API.get('/auth/farmers/'),
  getFarmer: (id) => API.get(`/auth/farmers/${id}/`),
  checkFarmerDelivery: (id, pincode) => API.get(`/auth/farmers/${id}/delivery/`, { params: { pincode } }),
};

export const productsAPI = {
  list: (params) => API.get('/products/', { params }),
  detail: (id) => API.get(`/products/${id}/`),
  create: (data) => API.post('/products/', data),
  update: (id, data) => API.patch(`/products/${id}/`, data),
  delete: (id) => API.delete(`/products/${id}/`),
  myProducts: () => API.get('/products/my/'),
  addReview: (id, data) => API.post(`/products/${id}/review/`, data),
  getRestockAlert: (id) => API.get(`/products/${id}/restock-alert/`),
  createRestockAlert: (id) => API.post(`/products/${id}/restock-alert/`),
  removeRestockAlert: (id) => API.delete(`/products/${id}/restock-alert/`),
};

export const ordersAPI = {
  place: (data) => API.post('/orders/place/', data),
  myOrders: () => API.get('/orders/my/'),
  farmerOrders: () => API.get('/orders/farmer/'),
  detail: (id) => API.get(`/orders/${id}/`),
  updateStatus: (id, data) => API.patch(`/orders/${id}/`, data),
};

export default API;
