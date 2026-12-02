import React, { useContext, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
    Bot,
    Check,
    Circle,
    Cloud,
    FileText,
    Globe,
    Image as ImageIcon,
    Info,
    Languages,
    Layers,
    Lock,
    Server,
    Target,
} from 'lucide-react-native';

import { apiClient } from '../api/client';
import { AuthContext } from '../context/AuthContext';
import { colors, radius, spacing } from '../theme';

interface ProviderOption {
    key: string;
    label: string;
    Icon: any;
    description: string;
}

const PROVIDERS: ProviderOption[] = [
    { key: 'google_free', label: 'Google Translate (Ücretsiz)', Icon: Globe, description: 'API key gerektirmez' },
    { key: 'mymemory', label: 'MyMemory', Icon: FileText, description: 'API key gerektirmez' },
    { key: 'deepl', label: 'DeepL', Icon: Layers, description: 'API key gerektirir' },
    { key: 'google', label: 'Google Cloud Translate', Icon: Cloud, description: 'API key gerektirir' },
    { key: 'yandex', label: 'Yandex Translate', Icon: Circle, description: 'API key gerektirir' },
    { key: 'libre', label: 'LibreTranslate', Icon: Server, description: 'Kendi sunucunuzda çalışır' },
    { key: 'ollama', label: 'Yerel AI (Ollama)', Icon: Bot, description: 'İnternet gerektirmez' },
];

const OCR_ENGINES: ProviderOption[] = [
    { key: 'easyocr', label: 'EasyOCR', Icon: ImageIcon, description: 'Daha hızlı, genel kullanım' },
    { key: 'paddleocr', label: 'PaddleOCR', Icon: ImageIcon, description: 'Paragraf okumada yüksek doğruluk' },
];

const LANGUAGES = [
    { code: 'en', label: 'İngilizce (EN)' },
    { code: 'tr', label: 'Türkçe (TR)' },
    { code: 'de', label: 'Almanca (DE)' },
    { code: 'fr', label: 'Fransızca (FR)' },
    { code: 'es', label: 'İspanyolca (ES)' },
    { code: 'it', label: 'İtalyanca (IT)' },
];

const DAILY_GOALS = [5, 10, 20, 30];

interface Toast {
    message: string;
    success: boolean;
}

export default function SettingsScreen() {
    const { user } = useContext(AuthContext);
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const [selectedProvider, setSelectedProvider] = useState('google_free');
    const [selectedOcrEngine, setSelectedOcrEngine] = useState('easyocr');
    const [sourceLang, setSourceLang] = useState('en');
    const [targetLang, setTargetLang] = useState('tr');
    const [dailyGoal, setDailyGoal] = useState(10);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState<Toast | null>(null);

    const fadeAnim = useRef(new Animated.Value(0)).current;

    const showToast = (message: string, success: boolean) => {
        setToast({ message, success });
        setTimeout(() => setToast(null), 2600);
    };

    useEffect(() => {
        Animated.timing(fadeAnim, { toValue: 1, duration: 280, useNativeDriver: true }).start();

        if (!user) {
            setLoading(false);
            return;
        }
        (async () => {
            try {
                const resp = await apiClient.get('/settings');
                const data = resp.data;
                setSelectedProvider(data.translation_provider || 'google_free');
                setSourceLang(data.source_lang || 'en');
                setTargetLang(data.target_lang || 'tr');
                setDailyGoal(data.daily_goal || 10);

                const engine = data.ocr_engine || (await AsyncStorage.getItem('ocr_engine')) || 'easyocr';
                setSelectedOcrEngine(engine);
                await AsyncStorage.setItem('ocr_engine', engine);
                await AsyncStorage.setItem('source_lang', data.source_lang || 'en');
                await AsyncStorage.setItem('target_lang', data.target_lang || 'tr');
            } catch {
                showToast('Ayarlar yüklenemedi', false);
            } finally {
                setLoading(false);
            }
        })();
    }, [user]);

    const savePatch = async (patch: Record<string, any>, successMsg: string) => {
        if (saving) return;
        setSaving(true);
        try {
            await apiClient.put('/settings', patch);
            showToast(successMsg, true);
        } catch {
            showToast('Ayar kaydedilemedi', false);
        } finally {
            setSaving(false);
        }
    };

    const handleSelectProvider = async (key: string) => {
        if (key === selectedProvider || saving) return;
        setSelectedProvider(key);
        const label = PROVIDERS.find((p) => p.key === key)?.label ?? key;
        await savePatch({ translation_provider: key }, `Çeviri motoru: ${label}`);
    };

    const handleOcrSelect = async (key: string) => {
        if (key === selectedOcrEngine || saving) return;
        setSelectedOcrEngine(key);
        await AsyncStorage.setItem('ocr_engine', key);
        const label = OCR_ENGINES.find((p) => p.key === key)?.label ?? key;
        await savePatch({ ocr_engine: key }, `OCR Motoru: ${label}`);
    };

    const handleLanguageChange = async (field: 'source_lang' | 'target_lang', code: string) => {
        if (saving) return;
        if (field === 'source_lang') {
            setSourceLang(code);
            await AsyncStorage.setItem('source_lang', code);
        } else {
            setTargetLang(code);
            await AsyncStorage.setItem('target_lang', code);
        }
        const label = LANGUAGES.find((l) => l.code === code)?.label ?? code;
        await savePatch(
            { [field]: code },
            `${field === 'source_lang' ? 'Kaynak dil' : 'Hedef dil'}: ${label}`
        );
    };

    const handleGoalChange = async (goal: number) => {
        if (goal === dailyGoal || saving) return;
        setDailyGoal(goal);
        await savePatch({ daily_goal: goal }, `Günlük hedef: ${goal} kart`);
    };

    if (loading) {
        return (
            <View style={s.centerPage}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={{ color: colors.textMuted, fontSize: 14, marginTop: 12 }}>Yükleniyor...</Text>
            </View>
        );
    }

    if (!user) {
        return (
            <View style={s.centerPage}>
                <Lock size={56} color={colors.textPrimary} style={{ marginBottom: 16 }} />
                <Text style={s.heading}>Giriş gerekli</Text>
                <Text style={[s.subheading, { textAlign: 'center', maxWidth: 280 }]}>
                    Ayarlarınızı özelleştirmek ve kaydetmek için önce hesabınıza giriş yapın.
                </Text>
            </View>
        );
    }

    return (
        <View style={s.page}>
            <ScrollView
                contentContainerStyle={[s.scroll, { padding: isMobile ? spacing.md : spacing.lg }]}
                showsVerticalScrollIndicator={false}
            >
                <Animated.View style={{ opacity: fadeAnim }}>
                    {/* Language Pair */}
                    <View style={s.sectionBlock}>
                        <View style={s.sectionTitleRow}>
                            <Languages size={22} color={colors.primary} />
                            <Text style={s.heading}>Dil Çifti</Text>
                        </View>
                        <Text style={s.subheading}>Çevirilerde kullanılacak varsayılan kaynak ve hedef dilleri seçin.</Text>

                        <Text style={s.chipGroupLabel}>Kaynak Dil</Text>
                        <View style={s.chipRow}>
                            {LANGUAGES.map((lang) => (
                                <TouchableOpacity
                                    key={`src-${lang.code}`}
                                    style={[s.chip, sourceLang === lang.code && s.chipSelected]}
                                    onPress={() => void handleLanguageChange('source_lang', lang.code)}
                                >
                                    <Text style={[s.chipText, sourceLang === lang.code && s.chipTextSelected]}>
                                        {lang.label}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        <Text style={[s.chipGroupLabel, { marginTop: 14 }]}>Hedef Dil</Text>
                        <View style={s.chipRow}>
                            {LANGUAGES.map((lang) => (
                                <TouchableOpacity
                                    key={`tgt-${lang.code}`}
                                    style={[s.chip, targetLang === lang.code && s.chipSelected]}
                                    onPress={() => void handleLanguageChange('target_lang', lang.code)}
                                >
                                    <Text style={[s.chipText, targetLang === lang.code && s.chipTextSelected]}>
                                        {lang.label}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>

                    {/* Daily Goal */}
                    <View style={s.sectionBlock}>
                        <View style={s.sectionTitleRow}>
                            <Target size={22} color={colors.secondary} />
                            <Text style={s.heading}>Günlük Çalışma Hedefi</Text>
                        </View>
                        <View style={[s.chipRow, { marginTop: 10 }]}>
                            {DAILY_GOALS.map((g) => (
                                <TouchableOpacity
                                    key={g}
                                    style={[s.chip, dailyGoal === g && s.chipSelected]}
                                    onPress={() => void handleGoalChange(g)}
                                >
                                    <Text style={[s.chipText, dailyGoal === g && s.chipTextSelected]}>
                                        {g} kart / gün
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>

                    {/* OCR Engine */}
                    <View style={s.sectionBlock}>
                        <Text style={[s.heading, { marginBottom: 6 }]}>OCR Motoru</Text>
                        <Text style={[s.subheading, { marginBottom: 14 }]}>
                            Görsellerden metin okuma için kullanılacak motoru seçin.
                        </Text>

                        {OCR_ENGINES.map((p) => {
                            const selected = p.key === selectedOcrEngine;
                            return (
                                <TouchableOpacity
                                    key={p.key}
                                    activeOpacity={0.7}
                                    onPress={() => void handleOcrSelect(p.key)}
                                    style={[s.card, selected && s.cardSelected]}
                                >
                                    <View style={s.cardLeft}>
                                        <View style={[s.radio, selected && s.radioSelected]}>
                                            {selected && <View style={s.radioDot} />}
                                        </View>
                                        <p.Icon size={20} color={selected ? colors.primary : colors.textPrimary} />
                                        <View style={s.labelGroup}>
                                            <Text style={[s.label, selected && s.labelSelected]}>{p.label}</Text>
                                            <Text style={s.desc}>{p.description}</Text>
                                        </View>
                                    </View>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {/* Translation Provider */}
                    <View style={s.sectionBlock}>
                        <Text style={[s.heading, { marginBottom: 6 }]}>Çeviri Motoru</Text>
                        <Text style={[s.subheading, { marginBottom: 14 }]}>
                            Seçilen servis çalışmazsa diğerleri otomatik olarak denenir.
                        </Text>

                        {PROVIDERS.map((p) => {
                            const selected = p.key === selectedProvider;
                            return (
                                <TouchableOpacity
                                    key={p.key}
                                    activeOpacity={0.7}
                                    onPress={() => void handleSelectProvider(p.key)}
                                    disabled={saving}
                                    style={[s.card, selected && s.cardSelected]}
                                >
                                    <View style={s.cardLeft}>
                                        <View style={[s.radio, selected && s.radioSelected]}>
                                            {selected && <View style={s.radioDot} />}
                                        </View>
                                        <p.Icon size={20} color={selected ? colors.primary : colors.textPrimary} />
                                        <View style={s.labelGroup}>
                                            <Text style={[s.label, selected && s.labelSelected]}>{p.label}</Text>
                                            <Text style={s.desc}>{p.description}</Text>
                                        </View>
                                    </View>
                                    {saving && selected && <ActivityIndicator size="small" color={colors.primary} />}
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {/* Info box */}
                    <View style={s.infoBox}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                            <Info size={16} color={colors.secondary} />
                            <Text style={[s.infoTitle, { marginBottom: 0 }]}>Yedekleme Sırası (Fallback)</Text>
                        </View>
                        <Text style={s.infoText}>
                            Google Free → MyMemory → DeepL → Google → Yandex → LibreTranslate → Ollama
                        </Text>
                        <Text style={[s.infoText, { marginBottom: 0 }]}>
                            Seçilen motor başarısız olursa, yapılandırılmış bir sonraki motor otomatik olarak devreye girer.
                        </Text>
                    </View>
                </Animated.View>
            </ScrollView>

            {toast && (
                <View style={[s.toast, { backgroundColor: toast.success ? colors.primary : colors.danger }]}>
                    {toast.success && <Check size={16} color={colors.bg} />}
                    <Text style={[s.toastText, { color: toast.success ? colors.bg : '#fff' }]}>{toast.message}</Text>
                </View>
            )}
        </View>
    );
}

const s = StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.bg },
    scroll: { paddingBottom: 56, maxWidth: 740, width: '100%', alignSelf: 'center' },
    centerPage: {
        flex: 1,
        backgroundColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
    },
    sectionBlock: { marginBottom: 28 },
    sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
    heading: { fontSize: 22, fontWeight: '800', color: colors.textPrimary },
    subheading: { fontSize: 14, color: colors.textMuted, lineHeight: 21 },
    chipGroupLabel: {
        fontSize: 12,
        fontWeight: '700',
        color: colors.textMuted,
        textTransform: 'uppercase',
        letterSpacing: 0.8,
        marginTop: 12,
        marginBottom: 8,
    },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
        paddingVertical: 8,
        paddingHorizontal: 14,
        borderRadius: radius.full,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
    },
    chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
    chipText: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
    chipTextSelected: { color: colors.bg, fontWeight: '700' },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        paddingVertical: 14,
        paddingHorizontal: 16,
        marginBottom: 10,
        borderWidth: 1.5,
        borderColor: colors.border,
    },
    cardSelected: { backgroundColor: colors.primaryDim, borderColor: colors.primary },
    cardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
    radio: {
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 2,
        borderColor: colors.textMuted,
        alignItems: 'center',
        justifyContent: 'center',
    },
    radioSelected: { borderColor: colors.primary },
    radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
    labelGroup: { flexDirection: 'column', gap: 2, flex: 1 },
    label: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
    labelSelected: { color: colors.primary },
    desc: { fontSize: 12, color: colors.textMuted },
    infoBox: {
        backgroundColor: colors.secondaryDim,
        borderRadius: radius.lg,
        padding: 18,
        borderWidth: 1,
        borderColor: `${colors.secondary}30`,
    },
    infoTitle: { fontSize: 13, fontWeight: '700', color: colors.secondary, marginBottom: 8 },
    infoText: { fontSize: 13, color: colors.textMuted, lineHeight: 20, marginBottom: 8 },
    toast: {
        position: 'absolute',
        bottom: 28,
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 12,
        paddingHorizontal: 22,
        borderRadius: radius.full,
    },
    toastText: { fontWeight: '700', fontSize: 14, textAlign: 'center' },
});
