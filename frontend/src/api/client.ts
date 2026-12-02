import axios from 'axios';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

declare const process: { env?: Record<string, string | undefined> } | undefined;

const debuggerHost = Constants.expoConfig?.hostUri;
const envApiUrl = process?.env?.EXPO_PUBLIC_API_URL?.trim();

function normalizeApiUrl(rawUrl: string): string {
    const stripped = rawUrl.replace(/\/+$/, '');
    return stripped.endsWith('/api') ? stripped : `${stripped}/api`;
}

export const API_URL = (() => {
    if (envApiUrl) {
        return normalizeApiUrl(envApiUrl);
    }

    if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.location?.hostname && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
            return `${window.location.protocol}//${window.location.hostname}:8000/api`;
        }
        return 'http://localhost:8000/api';
    }

    if (debuggerHost) {
        const portMatch = debuggerHost.match(/:(\d+)$/);
        if (portMatch) {
            return `http://${debuggerHost.replace(portMatch[0], ':8000')}/api`;
        }
        return `http://${debuggerHost.split(':')[0]}:8000/api`;
    }

    return Platform.OS === 'android' ? 'http://10.0.2.2:8000/api' : 'http://localhost:8000/api';
})();

export const apiClient = axios.create({
    baseURL: API_URL,
    timeout: 30000,
});
