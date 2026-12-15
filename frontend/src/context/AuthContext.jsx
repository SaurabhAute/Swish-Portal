import React, { createContext, useContext, useState, useEffect } from 'react';
import { authService } from '../services/api';

const AuthContext = createContext(null);

function readCachedUser() {
  try {
    const raw = localStorage.getItem('swish_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user) {
  try {
    if (user) {
      localStorage.setItem('swish_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('swish_user');
    }
  } catch {
    // Ignore storage quota errors
  }
}

export const AuthProvider = ({ children }) => {
  const initialToken = localStorage.getItem('swish_token');
  const initialCachedUser = initialToken ? readCachedUser() : null;

  const [user, setUser] = useState(initialCachedUser);
  const [isAuthenticated, setIsAuthenticated] = useState(Boolean(initialToken && initialCachedUser));
  const [loading, setLoading] = useState(Boolean(initialToken && !initialCachedUser));

  // Verify token and refresh user profile in background on mount
  useEffect(() => {
    const initAuth = async () => {
      const token = localStorage.getItem('swish_token');
      if (token) {
        try {
          const data = await authService.getMe();
          setUser(data.user);
          writeCachedUser(data.user);
          setIsAuthenticated(true);
        } catch (error) {
          console.error("Token verification failed:", error);
          localStorage.removeItem('swish_token');
          writeCachedUser(null);
          setUser(null);
          setIsAuthenticated(false);
        }
      }
      setLoading(false);
    };

    initAuth();
  }, []);

  const completeAuth = (data) => {
    if (data?.token) {
      localStorage.setItem('swish_token', data.token);
    }
    if (data?.user) {
      writeCachedUser(data.user);
      setUser(data.user);
    }
    setIsAuthenticated(Boolean(data?.token));
  };

  const login = async (credentials) => {
    try {
      const data = await authService.login(credentials);
      if (data?.requiresApproval) {
        return {
          success: false,
          requiresApproval: true,
          pollId: data.pollId,
          message: data.message,
        };
      }
      completeAuth(data);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        requiresVerification: Boolean(error.response?.data?.requiresVerification),
        error: error.response?.data?.message || 'Failed to login',
      };
    }
  };

  const register = async (userData) => {
    try {
      const data = await authService.register(userData);
      return { success: true, message: data.message };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to register',
      };
    }
  };

  const logout = () => {
    localStorage.removeItem('swish_token');
    writeCachedUser(null);
    setUser(null);
    setIsAuthenticated(false);
  };

  const updateUser = (updatedUser) => {
    setUser(updatedUser);
    writeCachedUser(updatedUser);
  };

  const refreshUser = async () => {
    try {
      const data = await authService.getMe();
      setUser(data.user);
      writeCachedUser(data.user);
      return data.user;
    } catch (error) {
      console.error('Failed to refresh user:', error);
    }
  };

  return (
    <AuthContext.Provider value={{ user, isAuthenticated, loading, login, register, completeAuth, logout, updateUser, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
