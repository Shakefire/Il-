"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import {
  authApi,
  TransientAuthError,
  User,
  LoginCredentials,
  RegisterCredentials,
  RegisterOwnerCredentials,
} from "@/lib/auth";
import { revokeWebPushOnLogout, syncWebPushIfAlreadyGranted } from "@/lib/web-push-client";

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  authError: string | null;
  login: (credentials: LoginCredentials) => Promise<User>;
  register: (credentials: RegisterCredentials) => Promise<User>;
  registerOwner: (credentials: RegisterOwnerCredentials) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const userRef = useRef<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const setUserSafe = useCallback((next: User | null) => {
    userRef.current = next;
    setUser(next);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const currentUser = await authApi.me();
      setAuthError(null);
      setUserSafe(currentUser);
      return currentUser;
    } catch (err) {
      // Transient 5xx / 429 / network errors MUST NOT wipe an authenticated session
      // nor trigger an accidental redirect to /login.
      if (err instanceof TransientAuthError) {
        setAuthError(err.message);
        return userRef.current;
      }
      setAuthError(null);
      setUserSafe(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [setUserSafe]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (credentials: LoginCredentials) => {
    const res = await authApi.login(credentials);
    if (res.user) {
      setUserSafe(res.user);
      void syncWebPushIfAlreadyGranted();
      return res.user;
    }
    throw new Error("No user returned from login.");
  };

  const register = async (credentials: RegisterCredentials) => {
    const res = await authApi.register(credentials);
    if (res.user) {
      setUserSafe(res.user);
      return res.user;
    }
    throw new Error("No user returned from registration.");
  };

  const registerOwner = async (credentials: RegisterOwnerCredentials) => {
    const res = await authApi.registerOwner(credentials);
    if (res.user) {
      setUserSafe(res.user);
      return res.user;
    }
    throw new Error("No user returned from owner registration.");
  };

  const logout = async () => {
    try {
      await revokeWebPushOnLogout();
    } catch {
      // Best-effort; session clear still proceeds.
    }
    await authApi.logout();
    setUserSafe(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        authError,
        login,
        register,
        registerOwner,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
