import { createContext, useContext, useState, useEffect } from 'react';
import { authAPI } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const clearAuthSession = () => {
    setUser(null);
  };

  useEffect(() => {
    const handleSessionEnd = () => clearAuthSession();
    localStorage.removeItem('token');
    authAPI.getProfile()
      .then(res => setUser(res.data))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
    window.addEventListener('auth:expired', handleSessionEnd);
    return () => {
      window.removeEventListener('auth:expired', handleSessionEnd);
    };
  }, []);

  const login = async (username, password) => {
    const res = await authAPI.login({ username, password });
    setUser(res.data.user);
    return res.data.user;
  };

  const loginWithGoogle = async (credential) => {
    const res = await authAPI.loginWithGoogle(credential);
    setUser(res.data.user);
    return res.data.user;
  };

  const register = async (data) => {
    const res = await authAPI.register(data);
    setUser(res.data.user);
    return res.data.user;
  };

  const sendFarmerOTP = (data) => authAPI.sendFarmerOTP(data);

  const verifyFarmerOTP = async (phone, otp) => {
    const res = await authAPI.verifyFarmerOTP({ phone, otp });
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = async () => {
    try {
      await authAPI.logout();
    } finally {
      clearAuthSession();
    }
  };

  const updateUser = (updatedUser) => setUser(updatedUser);

  return (
    <AuthContext.Provider value={{ user, loading, login, loginWithGoogle, register, sendFarmerOTP, verifyFarmerOTP, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
