import { Platform } from 'react-native';

const LANG_LOCALE_MAP: Record<string, string> = {
    en: 'en-US',
    tr: 'tr-TR',
    de: 'de-DE',
    fr: 'fr-FR',
    es: 'es-ES',
    it: 'it-IT',
    pt: 'pt-PT',
    ru: 'ru-RU',
    ja: 'ja-JP',
    ko: 'ko-KR',
    ar: 'ar-SA',
    zh: 'zh-CN',
};

/**
 * Speaks a word or sentence using dictionary audio (if provided on web)
 * or platform Text-to-Speech (Web Speech API on web, expo-speech on native if installed).
 */
export async function speakText(text: string, lang: string = 'en', audioUrl?: string | null): Promise<void> {
    const cleaned = text.trim();
    if (!cleaned) return;

    const locale = LANG_LOCALE_MAP[lang.toLowerCase()] || 'en-US';

    if (Platform.OS === 'web') {
        if (audioUrl && typeof Audio !== 'undefined') {
            try {
                const audio = new Audio(audioUrl);
                await audio.play();
                return;
            } catch {
                // Fall back to browser SpeechSynthesis
            }
        }

        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
                const utterance = new SpeechSynthesisUtterance(cleaned);
                utterance.lang = locale;
                utterance.rate = 0.95;
                window.speechSynthesis.speak(utterance);
            } catch {
                // Ignore speech synthesis errors on restricted browsers
            }
        }
        return;
    }

    // Native (Android / iOS): use expo-speech if bundled
    try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const Speech = require('expo-speech');
        if (Speech && typeof Speech.speak === 'function') {
            Speech.stop();
            Speech.speak(cleaned, { language: locale, rate: 0.95 });
        }
    } catch {
        // expo-speech not installed; no-op
    }
}
