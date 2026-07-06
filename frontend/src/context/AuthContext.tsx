import React, { createContext, useState, useContext, useEffect } from 'react';
import api from '../api/axios';

interface User {
  id: string;
  email: string;
  fullName: string;
  role: 'USER' | 'ADMIN';
  mfaEnabled: boolean;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<any>;
  register: (data: any) => Promise<void>;
  logout: () => Promise<void>;
  verifyMfa: (userId: string, token: string) => Promise<any>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    if (token) {
      api.get('/me')
        .then(res => {
          console.log('User profile:', res.data);
          setUser(res.data);
        })
        .catch((err) => {
          console.error('Error fetching profile:', err);
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const response = await api.post('/auth/login', { email, password });
      console.log('Login response:', response.data);
      
      if (response.data.requiresMFA) {
        return { requiresMFA: true, userId: response.data.userId };
      }
      
      localStorage.setItem('accessToken', response.data.accessToken);
      localStorage.setItem('refreshToken', response.data.refreshToken);
      setUser(response.data.user);
      return { requiresMFA: false, user: response.data.user };
    } catch (error: any) {
      console.error('Login error:', error.response?.data);
      throw error;
    }
  };

  const register = async (data: any) => {
    await api.post('/auth/register', data);
  };

  const logout = async () => {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      await api.post('/auth/logout', { refreshToken });
    }
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    setUser(null);
  };

  const verifyMfa = async (userId: string, token: string) => {
    const response = await api.post('/auth/mfa/validate-login', { userId, token });
    if (response.data.valid) {
      const tokenResponse = await api.post('/auth/mfa/complete', { userId, token });
      localStorage.setItem('accessToken', tokenResponse.data.accessToken);
      localStorage.setItem('refreshToken', tokenResponse.data.refreshToken);
      setUser(tokenResponse.data.user);
      return tokenResponse.data;
    }
    throw new Error('Código TOTP inválido');
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, verifyMfa }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};