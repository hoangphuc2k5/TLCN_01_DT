import axios from 'axios';

const resolveBaseURL = () => import.meta.env.VITE_BACKEND_URL || '';
const DEFAULT_TIMEOUT_MS = 20000;

const instance = axios.create({
  baseURL: resolveBaseURL(),
  timeout: DEFAULT_TIMEOUT_MS,
});

let authExpiredHandler = null;
export const registerAuthExpiredHandler = (handler) => {
  authExpiredHandler = handler;
};

instance.interceptors.request.use(
  (config) => {
    // Luôn resolve lại khi request (tránh baseURL sai lúc build)
    config.baseURL = resolveBaseURL();
    const token = localStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

const AUTH_EXEMPT_401 = /^\/v1\/api\/(online-payments\/vnpay\/return|auth\/(login|google|sso|phone\/|mfa))/;

instance.interceptors.response.use(
  (response) => (response?.data !== undefined ? response.data : response),
  (error) => {
    const token = localStorage.getItem('access_token');
    const authorization = error.config?.headers?.Authorization || error.config?.headers?.authorization;
    const reqUrl = String(error?.config?.url || '');
    // A response from an earlier session must not clear a token issued by a later login.
    if (error?.response?.status === 401 && token && authorization === `Bearer ${token}` && !AUTH_EXEMPT_401.test(reqUrl)) {
      localStorage.removeItem('access_token');
      authExpiredHandler?.();
    }
    if (error?.response?.data) return error.response.data;
    return Promise.reject(error);
  }
);

export default instance;
