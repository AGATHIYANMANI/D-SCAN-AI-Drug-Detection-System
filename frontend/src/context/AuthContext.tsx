import React, { createContext, useContext, useEffect, useState } from "react";
import api from "@/services/api";
import type { User } from "@/types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  startSession: () => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem("dscan_user");
    return raw ? (JSON.parse(raw) as User) : null;
  });
  const [loading, setLoading] = useState<boolean>(true);

  const refreshUser = async () => {
    const token = localStorage.getItem("dscan_token");
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get<User>("/api/auth/me");
      setUser(res.data);
      localStorage.setItem("dscan_user", JSON.stringify(res.data));
    } catch {
      localStorage.removeItem("dscan_token");
      localStorage.removeItem("dscan_user");
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (username: string, password: string) => {
    const res = await api.post<{ access_token: string; user: User }>("/api/auth/login", {
      username,
      password,
    });
    localStorage.setItem("dscan_token", res.data.access_token);
    localStorage.setItem("dscan_user", JSON.stringify(res.data.user));
    setUser(res.data.user);
  };

  const startSession = async () => {
    const res = await api.post<{ access_token: string; user: User }>("/api/auth/demo-start");
    localStorage.setItem("dscan_token", res.data.access_token);
    localStorage.setItem("dscan_user", JSON.stringify(res.data.user));
    setUser(res.data.user);
  };

  const logout = async () => {
    try {
      await api.post("/api/auth/logout");
    } catch {
      // ignore if token already expired
    } finally {
      localStorage.removeItem("dscan_token");
      localStorage.removeItem("dscan_user");
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, startSession, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
