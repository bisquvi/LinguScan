import React, { createContext, ReactNode, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { apiClient } from '../api/client';

const AUTH_STORAGE_KEY = 'auth_user';
const LEGACY_GALLERY_KEY = 'gallery_history';

export function getGalleryStorageKey(userId?: number | null): string {
    return userId ? `gallery_history_u_${userId}` : 'gallery_history_guest';
}

export interface User {
    id: number;
    username: string;
    token: string;
}

interface AuthContextType {
    user: User | null;
    authLoading: boolean;
    login: (user: User) => Promise<void>;
    logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType>({
    user: null,
    authLoading: true,
    login: async () => {},
    logout: async () => {},
});

async function persistUser(user: User) {
    await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
}

async function clearStoredUser(userId?: number | null) {
    await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
    // Clear private local scan history on logout so shared devices don't leak documents
    await AsyncStorage.removeItem(LEGACY_GALLERY_KEY).catch(() => {});
    if (userId) {
        await AsyncStorage.removeItem(getGalleryStorageKey(userId)).catch(() => {});
    }
    delete apiClient.defaults.headers.common.Authorization;
}

function applyAuthHeader(token: string) {
    apiClient.defaults.headers.common.Authorization = `Bearer ${token}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [authLoading, setAuthLoading] = useState(true);

    useEffect(() => {
        const loadUser = async () => {
            try {
                const storedUser = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
                if (!storedUser) {
                    return;
                }

                const parsedUser = JSON.parse(storedUser) as Partial<User>;
                if (!parsedUser?.token || !parsedUser?.username || !parsedUser?.id) {
                    await clearStoredUser();
                    return;
                }

                const validUser: User = {
                    id: parsedUser.id,
                    username: parsedUser.username,
                    token: parsedUser.token,
                };

                // Apply header BEFORE exposing user state to prevent 401 race conditions
                applyAuthHeader(validUser.token);
                setUser(validUser);

                // Silently validate session against /auth/me
                try {
                    const meResp = await apiClient.get('/auth/me');
                    if (meResp.data?.username && meResp.data.username !== validUser.username) {
                        const synced = { ...validUser, username: meResp.data.username };
                        setUser(synced);
                        await persistUser(synced);
                    }
                } catch (err: any) {
                    if (err?.response?.status === 401) {
                        setUser(null);
                        await clearStoredUser(validUser.id);
                    }
                }
            } catch (error) {
                console.error('Failed to load user', error);
                await clearStoredUser();
            } finally {
                setAuthLoading(false);
            }
        };

        void loadUser();
    }, []);

    useEffect(() => {
        const interceptor = apiClient.interceptors.response.use(
            (response) => response,
            async (error) => {
                const reqUrl: string = error?.config?.url || '';
                const isAuthAttempt = reqUrl.includes('/auth/login') || reqUrl.includes('/auth/register');
                if (error.response && error.response.status === 401 && !isAuthAttempt) {
                    setUser((prev) => {
                        void clearStoredUser(prev?.id);
                        return null;
                    });
                }
                return Promise.reject(error);
            }
        );
        return () => {
            apiClient.interceptors.response.eject(interceptor);
        };
    }, []);

    const login = async (userData: User) => {
        applyAuthHeader(userData.token);
        setUser(userData);
        await persistUser(userData);
    };

    const logout = async () => {
        const currentId = user?.id;
        try {
            if (user?.token) {
                applyAuthHeader(user.token);
                await apiClient.post('/auth/logout');
            }
        } catch (error) {
            console.warn('Logout request failed, clearing local session anyway.', error);
        } finally {
            setUser(null);
            await clearStoredUser(currentId);
        }
    };

    return (
        <AuthContext.Provider value={{ user, authLoading, login, logout }}>
            {children}
        </AuthContext.Provider>
    );
}
