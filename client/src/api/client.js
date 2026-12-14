const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5005/api';

function getToken() {
  return localStorage.getItem('resqfuel_token');
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed with status ${res.status}`);
  }

  return data;
}

export const api = {
  // Auth
  register: (body) => request('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body) => request('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => request('/auth/me'),
  updateProfile: (body) => request('/auth/profile', { method: 'PUT', body: JSON.stringify(body) }),
  getStationsList: () => request('/auth/stations-list'),

  // Stations
  getNearbyStations: (lat, lng, fuelType = 'petrol') =>
    request(`/stations/nearby?lat=${lat}&lng=${lng}&fuel_type=${fuelType}`),
  getMyStation: () => request('/stations/mine'),
  updateStation: (body) => request('/stations/mine', { method: 'PUT', body: JSON.stringify(body) }),
  toggleStationOpen: () => request('/stations/toggle-open', { method: 'PATCH' }),
  getStation: (id) => request(`/stations/${id}`),
  getStationWorkers: (id) => request(`/stations/${id}/workers`),

  // Orders
  createOrder: (body) => request('/orders', { method: 'POST', body: JSON.stringify(body) }),
  getMyOrders: () => request('/orders/my'),
  getStationOrders: () => request('/orders/station'),
  getWorkerOrders: () => request('/orders/worker'),
  getOrder: (id) => request(`/orders/${id}`),
  acceptOrder: (id) => request(`/orders/${id}/accept`, { method: 'PATCH' }),
  rejectOrder: (id, reason) => request(`/orders/${id}/reject`, { method: 'PATCH', body: JSON.stringify({ reason }) }),
  assignWorker: (id, workerId) => request(`/orders/${id}/assign`, { method: 'PATCH', body: JSON.stringify({ workerId }) }),
  updateOrderStatus: (id, status, otp) => request(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, otp }) }),
  confirmPayment: (id, paymentMethod) => request(`/orders/${id}/payment`, { method: 'PATCH', body: JSON.stringify({ paymentMethod }) }),
  rateOrder: (id, rating, review) => request(`/orders/${id}/rate`, { method: 'PATCH', body: JSON.stringify({ rating, review }) }),
  cancelOrder: (id) => request(`/orders/${id}/cancel`, { method: 'PATCH' }),

  // Workers
  getMyWorker: () => request('/workers/me'),
  updateWorkerStatus: (status) => request('/workers/status', { method: 'PATCH', body: JSON.stringify({ status }) }),
  broadcastLocation: (body) => request('/workers/location', { method: 'POST', body: JSON.stringify(body) }),

  // Admin
  getAdminStats: () => request('/admin/stats'),
  getAdminUsers: (role) => request(`/admin/users${role ? `?role=${role}` : ''}`),
  toggleUser: (id) => request(`/admin/users/${id}/toggle`, { method: 'PATCH' }),
  getAdminStations: () => request('/admin/stations'),
  verifyStation: (id) => request(`/admin/stations/${id}/verify`, { method: 'PATCH' }),
  getAdminOrders: (status) => request(`/admin/orders${status ? `?status=${status}` : ''}`),
  getLiveMapData: () => request('/admin/live-map'),
};

export default api;
