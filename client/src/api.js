const API_BASE = import.meta.env.VITE_API_URL || '/api';
const TOKEN_STORAGE_KEY = 'messsheet_jwt_token';

let onUnauthorizedCallback = null;

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearAuthToken() {
  setAuthToken(null);
}

export function setUnauthorizedHandler(fn) {
  onUnauthorizedCallback = fn;
}

async function request(path, options = {}) {
  const { auth = true, headers: extraHeaders, ...fetchOptions } = options;
  const headers = {
    'Content-Type': 'application/json',
    ...(extraHeaders || {}),
  };

  if (auth) {
    const token = getAuthToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...fetchOptions,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && auth) {
      clearAuthToken();
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback(data.error || 'Session expired. Please sign in again.');
      }
    }
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  // Auth
  register: (body) =>
    request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
      auth: false,
    }),
  login: (body) =>
    request('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
      auth: false,
    }),
  me: () => request('/auth/me'),

  // Months
  listMonths: () => request('/months'),
  createMonth: (body) =>
    request('/months', { method: 'POST', body: JSON.stringify(body) }),
  updateMonth: (monthId, body) =>
    request(`/months/${monthId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteMonth: (monthId) =>
    request(`/months/${monthId}`, { method: 'DELETE' }),
  getMonthData: (monthId) => request(`/months/${monthId}/data`),
  seedDemoMonth: () => request('/months/seed-demo', { method: 'POST' }),

  // Members
  addMember: (monthId, name) =>
    request(`/months/${monthId}/members`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  renameMember: (monthId, memberId, name) =>
    request(`/months/${monthId}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteMember: (monthId, memberId) =>
    request(`/months/${monthId}/members/${memberId}`, { method: 'DELETE' }),

  // Deposits
  addDeposit: (monthId, body) =>
    request(`/months/${monthId}/deposits`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateDeposit: (monthId, id, body) =>
    request(`/months/${monthId}/deposits/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteDeposit: (monthId, id) =>
    request(`/months/${monthId}/deposits/${id}`, { method: 'DELETE' }),

  // Bazars
  addBazar: (monthId, body) =>
    request(`/months/${monthId}/bazars`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateBazar: (monthId, id, body) =>
    request(`/months/${monthId}/bazars/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteBazar: (monthId, id) =>
    request(`/months/${monthId}/bazars/${id}`, { method: 'DELETE' }),

  // Daily Meals (Sheet)
  batchUpdateMeals: (monthId, entries) =>
    request(`/months/${monthId}/meals/batch`, {
      method: 'PUT',
      body: JSON.stringify({ entries }),
    }),

  // Expenses (Sheet)
  addExpenseItem: (monthId, body) =>
    request(`/months/${monthId}/expenses`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateExpenseItem: (monthId, itemId, body) =>
    request(`/months/${monthId}/expenses/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteExpenseItem: (monthId, itemId) =>
    request(`/months/${monthId}/expenses/${itemId}`, { method: 'DELETE' }),
  batchUpdateExpenseCells: (monthId, entries) =>
    request(`/months/${monthId}/expenses/cells/batch`, {
      method: 'PUT',
      body: JSON.stringify({ entries }),
    }),
};
