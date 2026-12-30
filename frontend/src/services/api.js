import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

function getOrCreateDeviceId() {
  try {
    let deviceId = localStorage.getItem('swish_device_id');
    if (!deviceId) {
      deviceId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem('swish_device_id', deviceId);
    }
    return deviceId;
  } catch {
    return '';
  }
}

// Add a request interceptor to attach JWT token and device ID
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('swish_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const deviceId = getOrCreateDeviceId();
    if (deviceId) {
      config.headers['X-Device-Id'] = deviceId;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

api.interceptors.response.use(response => response, error => {
  const message = error.response?.data?.message || '';
  if (error.response?.status === 403 && /^(Your account has been disabled|Account suspended until)/.test(message)) {
    const localMessage = message.replace(/until (\d{4}-\d\d-\d\dT[\d:.]+Z)/, (_, iso) => 'until ' + new Date(iso).toLocaleString());
    error.response.data.message = localMessage;
    localStorage.removeItem('swish_token');
    localStorage.removeItem('swish_user');
    if (location.pathname !== '/login') {
      sessionStorage.setItem('swish_status', localMessage);
      location.replace('/login');
    }
  }
  return Promise.reject(error);
});

export const safety = {
  preferences: async () => (await api.get('/users/preferences')).data.preferences,
  change: (id, kind, remove) => api.request({
    url: '/users/preferences/' + kind + '/' + id, method: remove ? 'delete' : 'put',
  }),
  manage: (id, action, data) => api.request({
    url: '/admin/users/' + id + '/' + action, method: data ? 'put' : 'delete', data,
  }),
};

export const authService = {
  register: async (userData) => {
    const response = await api.post('/auth/register', userData);
    return response.data;
  },

  verifyEmail: async (email, code) => {
    const response = await api.post('/auth/verify-email', { email, code });
    return response.data;
  },

  resendCode: async (email) => {
    const response = await api.post('/auth/resend-code', { email });
    return response.data;
  },

  login: async (credentials) => {
    const response = await api.post('/auth/login', credentials);
    return response.data;
  },

  googleLogin: async (payload) => {
    const response = await api.post('/auth/google', payload);
    return response.data;
  },

  loginStatus: async (pollId) => {
    const response = await api.post('/auth/login-status', { pollId });
    return response.data;
  },

  respondLoginApproval: async (token, action) => {
    const response = await api.post('/auth/login-approval', { token, action });
    return response.data;
  },

  getMe: async () => {
    const response = await api.get('/auth/me');
    return response.data;
  },

  forgotPassword: async (email, turnstileToken) => {
    const response = await api.post('/auth/forgot-password', {
      email,
      ...(turnstileToken ? { turnstileToken } : {}),
    });
    return response.data;
  },

  resetPassword: async (token, password) => {
    const response = await api.post(`/auth/reset-password/${token}`, { password });
    return response.data;
  },
};

export const userService = {
  // Profile CRUD (FR-02)
  getProfile: async () => {
    const response = await api.get('/users/profile');
    return response.data;
  },

  updateProfile: async (profileData) => {
    const response = await api.put('/users/profile', profileData);
    return response.data;
  },

  deleteAccount: async () => {
    const response = await api.delete('/users/profile');
    return response.data;
  },

  changePassword: async (passwords) => {
    const response = await api.put('/users/change-password', passwords);
    return response.data;
  },

  getUserById: async (id) => {
    const response = await api.get(`/users/${id}`);
    return response.data;
  },

  getAllUsers: async (params = {}) => {
    const response = await api.get('/users', { params });
    return response.data;
  },
};

// ── Posts Service (FR-03, FR-04) ─────────────────────────────
export const postService = {
  /**
   * Create a new post with an image and optional caption.
   * @param {File} imageFile - The image file to upload
   * @param {string} caption - Optional caption text
   * @returns {Promise<object>} - { message, post }
   */
  createPost: async (imageFile, caption = '', requestId) => {
    const formData = new FormData();
    formData.append('image', imageFile);
    if (requestId) formData.append('requestId', requestId);
    formData.append('caption', caption);

    const response = await api.post('/posts', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },

  /**
   * Fetch the campus feed (newest first, cursor-based pagination).
   * @param {{ limit?: number, cursor?: string }} params
   * @returns {Promise<{ posts: object[], nextCursor: string|null, hasMore: boolean }>}
   */
  getFeed: async (params = {}) => {
    const response = await api.get('/posts', { params });
    return response.data;
  },

  /**
   * Fetch posts by a specific user.
   * @param {string} userId
   * @param {{ limit?: number, cursor?: string }} params
   * @returns {Promise<{ posts: object[], nextCursor: string|null, hasMore: boolean }>}
   */
  getUserPosts: async (userId, params = {}) => {
    const response = await api.get(`/posts/user/${userId}`, { params });
    return response.data;
  },

  /**
   * Delete the current user's own post.
   * @param {string} postId
   * @returns {Promise<{ message: string }>}
   */
  deletePost: async (postId) => {
    const response = await api.delete(`/posts/${postId}`);
    return response.data;
  },

  /**
   * Toggle like on a post.
   * @param {string} postId
   * @returns {Promise<{ liked: boolean, likeCount: number }>}
   */
  toggleLike: async (postId) => {
    const response = await api.post(`/posts/${postId}/like`);
    return response.data;
  },

  /**
   * Fetch paginated comments for a post.
   * @param {string} postId
   * @param {{ limit?: number, cursor?: string }} params
   * @returns {Promise<{ comments: object[], nextCursor: string|null, hasMore: boolean }>}
   */
  getComments: async (postId, params = {}) => {
    const response = await api.get(`/posts/${postId}/comments`, { params });
    return response.data;
  },

  /**
   * Add a new comment to a post.
   * @param {string} postId
   * @param {string} text
   * @returns {Promise<object>}
   */
  addComment: async (postId, text) => {
    const response = await api.post(`/posts/${postId}/comments`, { text });
    return response.data;
  },

  /**
   * Delete a comment by ID (author only).
   * @param {string} commentId
   * @returns {Promise<{ message: string }>}
   */
  deleteComment: async (commentId) => {
    const response = await api.delete(`/comments/${commentId}`);
    return response.data;
  },
};

// ── Engagement Standalone Helpers (Person 3) ─────────────────
export const toggleLike = async (postId) => {
  const response = await api.post(`/posts/${postId}/like`);
  return response.data;
};

export const getComments = async (postId, params = {}) => {
  const response = await api.get(`/posts/${postId}/comments`, { params });
  return response.data;
};

export const addComment = async (postId, text, parentId, requestId) => {
  const response = await api.post(`/posts/${postId}/comments`, { text, parentId, requestId });
  return response.data;
};

export const deleteComment = async (commentId) => {
  const response = await api.delete(`/comments/${commentId}`);
  return response.data;
};

export const followUser = async (userId) => {
  const response = await api.post(`/users/${userId}/follow`);
  return response.data;
};

export const unfollowUser = async (userId) => {
  const response = await api.delete(`/users/${userId}/follow`);
  return response.data;
};

export const getFollowers = async (userId, params = {}) => {
  const response = await api.get(`/users/${userId}/followers`, { params });
  return response.data;
};

export const getFollowing = async (userId, params = {}) => {
  const response = await api.get(`/users/${userId}/following`, { params });
  return response.data;
};

export default api;

// Explore API
export const exploreService = {
  getTrendingPosts: async (params = {}) => {
    const response = await api.get('/explore/trending', { params });
    return response.data;
  },

  getSuggestedUsers: async (params = {}) => {
    const response = await api.get('/explore/users', { params });
    return response.data;
  },
};

export const adminService = {
  // Get dashboard statistics
  getStats: async () => {
    const response = await api.get('/admin/stats');
    return response.data;
  },

  // Get all reports, optionally filtered by status
  getReports: async (status, reason) => {
    const response = await api.get('/admin/reports', {
      params: { status: status || undefined, reason: reason || undefined },
    });
    return response.data;
  },

  getRemovedPosts: async page =>
    (await api.get('/admin/posts/removed', { params: { page } })).data,

  restorePost: async (id, note) =>
    (await api.patch('/admin/posts/' + id + '/restore', { note })).data,

  // Remove a post
  removePost: async (postId) => {
    const response = await api.patch(
      `/admin/posts/${postId}/remove`
    );
    return response.data;
  },

  // Update report status
  updateReportStatus: async (reportId, status) => {
    const response = await api.patch(
      `/admin/reports/${reportId}/status`,
      { status }
    );
    return response.data;
  },

    // Get all users for admin management
  getUsers: async (params = {}) => {
    const response = await api.get('/admin/users', { params });
    return response.data;
  },

  // Disable or reactivate a user
  updateUserStatus: async (userId, isDisabled) => {
    const response = await api.patch(
      `/admin/users/${userId}/status`,
      { isDisabled }
    );
    return response.data;
  },

  // Campus verification settings & invite codes
  getCampusSettings: async () => {
    const response = await api.get('/admin/campus-settings');
    return response.data;
  },

  updateCampusSettings: async (allowedDomains) => {
    const response = await api.put('/admin/campus-settings', { allowedDomains });
    return response.data;
  },

  getInviteCodes: async () => {
    const response = await api.get('/admin/invite-codes');
    return response.data;
  },

  createInviteCode: async (payload = {}) => {
    const response = await api.post('/admin/invite-codes', payload);
    return response.data;
  },

  revokeInviteCode: async (inviteId) => {
    const response = await api.patch(`/admin/invite-codes/${inviteId}/revoke`);
    return response.data;
  },
};

export const reportService = {
  // Submit a report for a post
  createReport: async (postId, reason, details = '') => {
    const response = await api.post('/reports', {
      postId,
      reason,
      details,
    });

    return response.data;
  },
};

export const getApiErrorMessage = (error, fallback = 'Something went wrong. Please try again.') => {
  return (
    error?.response?.data?.message ||
    error?.message ||
    fallback
  );
};

export const notificationService = {
  getNotifications: async (params = {}) => {
    const response = await api.get('/notifications', { params });
    return response.data;
  },

  markAsRead: async (notificationId) => {
    const response = await api.patch(`/notifications/${notificationId}/read`);
    return response.data;
  },

  markAllAsRead: async () => {
    const response = await api.patch('/notifications/read-all');
    return response.data;
  },
};



export const announcements = {
  list: async cursor => (await api.get('/announcements', { params: { cursor } })).data,
  save: async ({ _id, __v, title, body, requestId }, remove) => (await api.request({
    url: '/admin/announcements' + (_id ? '/' + _id : ''),
    method: remove ? 'delete' : _id ? 'patch' : 'post',
    data: { title, body, version: __v, requestId },
  })).data,
};

export async function loadMedia(path, signal) {
  const response = await api.get(path, { responseType: 'blob', signal });
  return URL.createObjectURL(response.data);
}

export const discovery = {
  page: async (kind, q, cursor, signal) => (await api.get(
    kind === 'single' ? '/posts/' + encodeURIComponent(q) : '/posts/discover',
    { params: kind === 'single' ? {} : { kind, q, cursor }, signal },
  )).data,
  save: async (id, saved) => (await api.request({
    method: saved ? 'put' : 'delete', url: '/posts/' + id + '/save',
  })).data,
  edit: async (id, caption, revision) =>
    (await api.patch('/posts/' + id, { caption, revision })).data.posts[0],
};
