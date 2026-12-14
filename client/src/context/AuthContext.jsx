import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [station, setStation] = useState(null);
  const [worker, setWorker] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    const token = localStorage.getItem('resqfuel_token');
    if (!token) { setLoading(false); return; }
    try {
      const data = await api.me();
      setUser(data.user);
      if (data.station) setStation(data.station);
      if (data.worker) setWorker(data.worker);
    } catch {
      localStorage.removeItem('resqfuel_token');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadUser(); }, [loadUser]);

  const login = async (email, password) => {
    const data = await api.login({ email, password });
    localStorage.setItem('resqfuel_token', data.token);
    setUser(data.user);
    if (data.station) setStation(data.station);
    if (data.worker) setWorker(data.worker);
    return data;
  };

  const register = async (body) => {
    const data = await api.register(body);
    localStorage.setItem('resqfuel_token', data.token);
    setUser(data.user);
    return data;
  };

  const logout = () => {
    localStorage.removeItem('resqfuel_token');
    setUser(null);
    setStation(null);
    setWorker(null);
  };

  const refreshStation = async () => {
    if (user?.role === 'station') {
      try {
        const data = await api.getMyStation();
        setStation(data.station);
      } catch {}
    }
  };

  const refreshWorker = async () => {
    if (user?.role === 'worker') {
      try {
        const data = await api.getMyWorker();
        setWorker(data.worker);
      } catch {}
    }
  };

  return (
    <AuthContext.Provider value={{ user, station, worker, loading, login, register, logout, refreshStation, refreshWorker, loadUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
