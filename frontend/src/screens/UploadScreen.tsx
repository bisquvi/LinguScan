import React, { useContext, useEffect, useRef, useState } from 'react';
import { colors, radius } from '../theme';
import {
    View, Text, StyleSheet, ActivityIndicator,
    Modal, TouchableOpacity, Platform, FlatList, ScrollView, Image, Animated, Dimensions
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '../api/client';
import ImageOCRViewer from '../components/ImageOCRViewer';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AuthContext, getGalleryStorageKey } from '../context/AuthContext';
import LoginModal from '../components/LoginModal';
import { RootStackParamList } from '../types/navigation';
import { OCRResult, ViewMode } from '../types/ocr';
import { showAlert } from '../utils/alert';
import { speakText } from '../utils/speech';
import { ImageIcon, ImagePlus, Library, PenTool, Settings, User, LogOut, BookOpen, Check, X, Menu, Type, AlignLeft, FileText, BarChart2, ChevronRight, Wrench, Camera, Sparkles, Volume2 } from 'lucide-react-native';

const { width: SCREEN_W, height: SCREEN_HEIGHT } = Dimensions.get('window');
const IS_MOBILE = SCREEN_W < 768;

const MAX_GALLERY = 5;

interface GalleryItem {
    base64: string;
    ocrData: OCRResult[];
    timestamp: number;
}

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Upload'>;

// ── Highlighted sentence ─────────────────────────────────────────
function HighlightedSentence({ sentence, highlight }: { sentence: string; highlight: string }) {
    const tokens = sentence.split(' ');
    const needle = highlight.toLowerCase().replace(/[^a-z]/g, '');
    return (
        <Text style={exampleSentenceStyle}>
            {tokens.map((token, i) => {
                const clean = token.toLowerCase().replace(/[^a-z]/g, '');
                const isMatch = !!needle && clean === needle;
                return (
                    <Text key={i} style={isMatch ? highlightStyle : plainTokenStyle}>
                        {token}{i < tokens.length - 1 ? ' ' : ''}
                    </Text>
                );
            })}
        </Text>
    );
}
const exampleSentenceStyle = { fontSize: 14, color: '#EAE6BC', lineHeight: 22, flexWrap: 'wrap' as const };
const highlightStyle = { color: '#B5E18B', fontWeight: 'bold' as const };
const plainTokenStyle = { color: '#EAE6BC' };

interface Deck { id: number; name: string; }

// Simple inline toast state
interface Toast { message: string; success: boolean; }

// Cover colors mirrored from DecksScreen
const COVER_COLORS = [
    '#FF6B35', '#5B8CFF', '#3DD68C', '#A78BFA',
    '#FFB347', '#4ECDC4', '#FF6B9D', '#50E3C2',
];

export default function UploadScreen() {
    const [imageUri, setImageUri] = useState<string | null>(null);
    const [ocrData, setOcrData] = useState<OCRResult[]>([]);
    const [loading, setLoading] = useState(false);
    const [zoomScale, setZoomScale] = useState(1);
    const [toolsOpen, setToolsOpen] = useState(false);
    const [loginModalVisible, setLoginModalVisible] = useState(false);
    const { user, logout } = useContext(AuthContext);
    const animation = useRef(new Animated.Value(0)).current;

    const toggleTools = () => {
        const toValue = toolsOpen ? 0 : 1;
        Animated.spring(animation, {
            toValue,
            useNativeDriver: false,
            friction: 5,
            tension: 40
        }).start();
        setToolsOpen(!toolsOpen);
    };

    const sat1X = animation.interpolate({ inputRange: [0, 1], outputRange: [0, -45] });
    const sat1Y = animation.interpolate({ inputRange: [0, 1], outputRange: [0, -80] });
    
    const sat2X = animation.interpolate({ inputRange: [0, 1], outputRange: [0, -85] });
    const sat2Y = animation.interpolate({ inputRange: [0, 1], outputRange: [0, -30] });

    // View mode state
    const [viewMode, setViewMode] = useState<ViewMode>('words');

    // Gallery state
    const [gallery, setGallery] = useState<GalleryItem[]>([]);
    const [galleryVisible, setGalleryVisible] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [profileMenuOpen, setProfileMenuOpen] = useState(false);

    const [selectedText, setSelectedText] = useState('');
    const [translation, setTranslation] = useState({
        t: '', m: '', example: '', provider: '',
        phonetic: '' as string | null,
        audioUrl: '' as string | null,
        loadingTranslation: false,  // çeviri geliyor
        loadingEnrich: false,       // anlam/örnek geliyor
    });
    const [translationVisible, setTranslationVisible] = useState(false);
    const [sentenceTranslationVisible, setSentenceTranslationVisible] = useState(false);

    // Deck picker state
    const [deckPickerVisible, setDeckPickerVisible] = useState(false);
    const [sentenceDeckPickerVisible, setSentenceDeckPickerVisible] = useState(false);
    const [decks, setDecks] = useState<Deck[]>([]);
    const [sentenceDecks, setSentenceDecks] = useState<Deck[]>([]);
    const [fetchingDecks, setFetchingDecks] = useState(false);
    const [addingCard, setAddingCard] = useState(false);

    // Toast
    const [toast, setToast] = useState<Toast | null>(null);

    const navigation = useNavigation<NavigationProp>();
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const activeBlobUrlRef = useRef<string | null>(null);

    const requestLogin = () => {
        showAlert('Giriş Gerekli', 'Bu işlem için lütfen giriş yapınız.');
        setLoginModalVisible(true);
    };

    const setManagedImageUri = (uri: string | null) => {
        if (Platform.OS === 'web' && activeBlobUrlRef.current && activeBlobUrlRef.current !== uri) {
            URL.revokeObjectURL(activeBlobUrlRef.current);
            activeBlobUrlRef.current = null;
        }
        if (Platform.OS === 'web' && uri && uri.startsWith('blob:')) {
            activeBlobUrlRef.current = uri;
        }
        setImageUri(uri);
    };

    // ── Gallery helpers (scoped per user for privacy) ───────────────
    const galleryStorageKey = getGalleryStorageKey(user?.id);

    useEffect(() => {
        loadGallery();
    }, [galleryStorageKey]);

    useEffect(() => {
        return () => {
            if (Platform.OS === 'web' && activeBlobUrlRef.current) {
                URL.revokeObjectURL(activeBlobUrlRef.current);
            }
        };
    }, []);

    // Web Ctrl+V clipboard image paste support
    useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return;
        const onPaste = (event: ClipboardEvent) => {
            const items = event.clipboardData?.items;
            if (!items) return;
            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                if (item.type.startsWith('image/')) {
                    const file = item.getAsFile();
                    if (file) {
                        const uri = URL.createObjectURL(file);
                        setManagedImageUri(uri);
                        void processImageWeb(file, uri);
                        break;
                    }
                }
            }
        };
        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
    }, [galleryStorageKey]);

    const loadGallery = async () => {
        try {
            const raw = await AsyncStorage.getItem(galleryStorageKey);
            setGallery(raw ? JSON.parse(raw) : []);
        } catch {
            setGallery([]);
        }
    };

    const blobToBase64 = (blobUrl: string): Promise<string> => {
        return new Promise((resolve, reject) => {
            fetch(blobUrl)
                .then(r => r.blob())
                .then(blob => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result as string);
                    reader.onerror = reject;
                    reader.readAsDataURL(blob);
                })
                .catch(reject);
        });
    };

    const saveToGallery = async (uri: string, ocr: OCRResult[]) => {
        try {
            let base64 = uri;
            if (uri.startsWith('blob:')) {
                base64 = await blobToBase64(uri);
            }
            // Skip oversized base64 strings (>1.5MB) to prevent localStorage QuotaExceededError
            if (Platform.OS === 'web' && base64.length > 1_500_000) {
                return;
            }
            const item: GalleryItem = { base64, ocrData: ocr, timestamp: Date.now() };
            const updated = [item, ...gallery.filter(g => g.base64 !== base64)].slice(0, MAX_GALLERY);
            setGallery(updated);
            await AsyncStorage.setItem(galleryStorageKey, JSON.stringify(updated));
        } catch { }
    };

    const selectFromGallery = (item: GalleryItem) => {
        setManagedImageUri(null);
        setOcrData([]);
        setTimeout(() => {
            setManagedImageUri(item.base64);
            setOcrData(item.ocrData);
            setViewMode('words');
            setZoomScale(1);
        }, 0);
        setGalleryVisible(false);
    };

    // ── Toast helper ─────────────────────────────────────────────
    const showToast = (message: string, success: boolean) => {
        setToast({ message, success });
        setTimeout(() => setToast(null), 3000);
    };

    // ── Web file picker & Demo sample ────────────────────────────
    const pickImageWeb = () => fileInputRef.current?.click();

    const onWebFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const uri = URL.createObjectURL(file);
        setManagedImageUri(uri);
        void processImageWeb(file, uri);
        event.target.value = '';
    };

    const loadDemoSample = async () => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') {
            showAlert('Örnek Görsel', 'Lütfen galeriden veya kameradan bir İngilizce metin görseli seçin.');
            return;
        }
        try {
            const canvas = document.createElement('canvas');
            canvas.width = 960;
            canvas.height = 540;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;

            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#111827';
            ctx.font = 'bold 34px Georgia, serif';
            ctx.fillText('The Power of Consistent Reading', 54, 88);
            ctx.font = '28px Georgia, serif';
            const lines = [
                'Every morning, Clara opened her favorite notebook and',
                'discovered fascinating words hidden inside classic novels.',
                'Curiosity and patience gradually transformed difficult',
                'sentences into effortless everyday conversations.',
            ];
            lines.forEach((line, idx) => {
                ctx.fillText(line, 54, 165 + idx * 64);
            });

            canvas.toBlob((blob) => {
                if (!blob) return;
                const demoFile = new File([blob], 'linguscan_demo.png', { type: 'image/png' });
                const uri = URL.createObjectURL(demoFile);
                setManagedImageUri(uri);
                void processImageWeb(demoFile, uri);
            }, 'image/png');
        } catch {
            showToast('Örnek görsel oluşturulamadı.', false);
        }
    };

    const processImageWeb = async (file: File, uri: string) => {
        setLoading(true);
        setOcrData([]);
        setViewMode('words');
        setZoomScale(1);
        try {
            const formData = new FormData();
            formData.append('file', file, file.name);
            const engine = (await AsyncStorage.getItem('ocr_engine')) || 'easyocr';
            const response = await apiClient.post(`/process-image?engine=${engine}`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
                timeout: 120000,
            });
            setOcrData(response.data);
            await saveToGallery(uri, response.data);
        } catch (err: any) {
            const msg = err?.response?.data?.detail || 'Görüntü işlenemedi. Lütfen tekrar deneyin.';
            showToast(msg, false);
        } finally {
            setLoading(false);
        }
    };

    const pickImage = async () => {
        if (Platform.OS === 'web') { pickImageWeb(); return; }
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.85,
        });
        if (!result.canceled) {
            setManagedImageUri(result.assets[0].uri);
            void processImageMobile(result.assets[0]);
        }
    };

    const takePhoto = async () => {
        if (Platform.OS === 'web') { pickImageWeb(); return; }
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
            showAlert('Kamera İzni Gerekli', 'Fotoğraf çekebilmek için kamera izni vermelisiniz.');
            return;
        }
        const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.85,
        });
        if (!result.canceled) {
            setManagedImageUri(result.assets[0].uri);
            void processImageMobile(result.assets[0]);
        }
    };

    const processImageMobile = async (asset: ImagePicker.ImagePickerAsset) => {
        setLoading(true);
        setOcrData([]);
        setViewMode('words');
        setZoomScale(1);
        try {
            const formData = new FormData();
            formData.append('file', { uri: asset.uri, name: 'upload.jpg', type: 'image/jpeg' } as any);
            const engine = (await AsyncStorage.getItem('ocr_engine')) || 'easyocr';
            const response = await apiClient.post(`/process-image?engine=${engine}`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
                timeout: 120000,
            });
            setOcrData(response.data);
            void saveToGallery(asset.uri, response.data);
        } catch (err: any) {
            const msg = err?.response?.data?.detail || 'Görüntü işlenemedi.';
            showToast(msg, false);
        } finally {
            setLoading(false);
        }
    };

    // ── OCR text press → translate ─────────────────────────────────
    const handleTextPress = async (text: string) => {
        const isWord = !text.includes(' ');
        const formattedText = isWord ? text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() : text;
        setSelectedText(formattedText);
        setTranslation({
            t: '', m: '', example: '', provider: '',
            phonetic: null, audioUrl: null,
            loadingTranslation: true, loadingEnrich: false,
        });
        setTranslationVisible(true);

        const sourceLang = (await AsyncStorage.getItem('source_lang')) || 'en';
        const targetLang = (await AsyncStorage.getItem('target_lang')) || 'tr';

        // ── Aşama 1: Sadece çeviri (hızlı) ─────────────────────────
        try {
            const resp = await apiClient.post('/translate/quick', {
                text: formattedText,
                is_word: isWord,
                source_lang: sourceLang,
                target_lang: targetLang,
            });
            setTranslation(prev => ({
                ...prev,
                t: resp.data.translation,
                provider: resp.data.provider_used ?? '',
                loadingTranslation: false,
                loadingEnrich: isWord,
            }));
        } catch {
            setTranslation(prev => ({ ...prev, t: 'Çeviri başarısız', loadingTranslation: false, loadingEnrich: false }));
            return;
        }

        // ── Aşama 2: Anlam + örnek + telaffuz ──────────────────────
        if (isWord) {
            try {
                const enrichResp = await apiClient.post('/translate/enrich', {
                    text: formattedText,
                    is_word: true,
                    source_lang: sourceLang,
                    target_lang: targetLang,
                });
                setTranslation(prev => ({
                    ...prev,
                    m: enrichResp.data.meaning ?? '',
                    example: enrichResp.data.example ?? '',
                    phonetic: enrichResp.data.phonetic ?? null,
                    audioUrl: enrichResp.data.audio_url ?? null,
                    loadingEnrich: false,
                }));
            } catch {
                setTranslation(prev => ({ ...prev, m: '', loadingEnrich: false }));
            }
        }
    };

    const handleSentencePress = async (text: string) => {
        setSelectedText(text);
        setTranslation({
            t: '', m: '', example: '', provider: '',
            phonetic: null, audioUrl: null,
            loadingTranslation: true, loadingEnrich: false,
        });
        setSentenceTranslationVisible(true);

        const sourceLang = (await AsyncStorage.getItem('source_lang')) || 'en';
        const targetLang = (await AsyncStorage.getItem('target_lang')) || 'tr';

        try {
            const resp = await apiClient.post('/translate/quick', {
                text,
                is_word: false,
                source_lang: sourceLang,
                target_lang: targetLang,
            });
            setTranslation(prev => ({
                ...prev,
                t: resp.data.translation,
                provider: resp.data.provider_used ?? '',
                loadingTranslation: false,
                loadingEnrich: false,
            }));
        } catch {
            setTranslation(prev => ({ ...prev, t: 'Çeviri başarısız', loadingTranslation: false, loadingEnrich: false }));
        }
    };

    // ── Add to Deck ────────────────────────────────────────────────
    const openDeckPicker = async (isSentence: boolean = false) => {
        if (!user) {
            requestLogin();
            return;
        }

        setFetchingDecks(true);
        if (isSentence) {
            setSentenceDeckPickerVisible(true);
        } else {
            setDeckPickerVisible(true);
        }
        try {
            const endpoint = isSentence ? '/sentences/decks/' : '/decks/';
            const resp = await apiClient.get(endpoint);
            if (isSentence) {
                setSentenceDecks(resp.data);
            } else {
                setDecks(resp.data);
            }
        } catch {
            showToast('Desteler yüklenemedi.', false);
            setDeckPickerVisible(false);
            setSentenceDeckPickerVisible(false);
        } finally {
            setFetchingDecks(false);
        }
    };

    const addToSelectedDeck = async (deck: Deck, isSentence: boolean = false) => {
        setAddingCard(true);
        try {
            if (isSentence) {
                await apiClient.post(`/sentences/decks/${deck.id}/cards`, {
                    front: selectedText,
                    back: translation.t,
                });
                setSentenceDeckPickerVisible(false);
                setSentenceTranslationVisible(false);
            } else {
                await apiClient.post(`/decks/${deck.id}/cards`, {
                    front: selectedText,
                    back: translation.t,
                    context: translation.example || translation.m || undefined,
                });
                setDeckPickerVisible(false);
                setTranslationVisible(false);
            }
            showToast(`"${selectedText}" → "${deck.name}" destesine eklendi!`, true);
        } catch {
            showToast('Kart eklenemedi. Lütfen tekrar dene.', false);
        } finally {
            setAddingCard(false);
        }
    };

    // ── Render ─────────────────────────────────────────────────────
    return (
        <View style={styles.container}>
            {/* Hidden file input (web only) */}
            {Platform.OS === 'web' && (
                <input
                    ref={fileInputRef} type="file" accept="image/*"
                    style={{ display: 'none' }}
                    onChange={onWebFileChange as any}
                />
            )}

            <View style={styles.header}>
                {/* Hamburger Menu */}
                <View style={{ zIndex: 999, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TouchableOpacity style={styles.hamburgerBtn} onPress={() => setMenuOpen(!menuOpen)}>
                        <Menu size={24} color={colors.textPrimary} />
                    </TouchableOpacity>

                    {menuOpen && (
                        <View style={styles.dropdownMenu}>
                            <TouchableOpacity
                                style={[styles.dropdownItem, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}
                                onPress={() => { setMenuOpen(false); setGalleryVisible(true); }}
                            >
                                <ImageIcon size={18} color={colors.textPrimary} />
                                <Text style={styles.dropdownItemText}>Galeri</Text>
                            </TouchableOpacity>
                            {IS_MOBILE && (
                                <>
                                    <TouchableOpacity
                                        style={[styles.dropdownItem, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}
                                        onPress={() => { setMenuOpen(false); pickImage(); }}
                                    >
                                        <ImagePlus size={18} color={colors.textPrimary} />
                                        <Text style={styles.dropdownItemText}>Görsel Seç</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.dropdownItem, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}
                                        onPress={() => { setMenuOpen(false); void takePhoto(); }}
                                    >
                                        <Camera size={18} color={colors.textPrimary} />
                                        <Text style={styles.dropdownItemText}>Kamera ile Tara</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.dropdownItem, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}
                                        onPress={() => {
                                            setMenuOpen(false);
                                            if (!user) { requestLogin(); return; }
                                            navigation.navigate('Decks');
                                        }}
                                    >
                                        <Library size={18} color={colors.textPrimary} />
                                        <Text style={styles.dropdownItemText}>Destelerim</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.dropdownItem, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}
                                        onPress={() => {
                                            setMenuOpen(false);
                                            if (!user) { requestLogin(); return; }
                                            navigation.navigate('SentenceDecks');
                                        }}
                                    >
                                        <PenTool size={18} color={colors.textPrimary} />
                                        <Text style={styles.dropdownItemText}>Cümlelerim</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.dropdownItem, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}
                                        onPress={() => {
                                            setMenuOpen(false);
                                            if (!user) { requestLogin(); return; }
                                            navigation.navigate('Settings');
                                        }}
                                    >
                                        <Settings size={18} color={colors.textPrimary} />
                                        <Text style={styles.dropdownItemText}>Ayarlar</Text>
                                    </TouchableOpacity>
                                </>
                            )}
                        </View>
                    )}
                </View>

                {/* Center Buttons - Desktop only */}
                {!IS_MOBILE && (
                    <View style={styles.headerBtns}>
                        <TouchableOpacity style={[styles.headerBtn, { flexDirection: 'row', alignItems: 'center', gap: 6 }]} onPress={pickImage}>
                            <ImagePlus size={16} color={colors.bg} />
                            <Text style={styles.headerBtnText}>Görsel Seç</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.headerBtn, styles.decksBtn, { flexDirection: 'row', alignItems: 'center', gap: 6 }]} onPress={() => {
                            if (!user) { requestLogin(); return; }
                            navigation.navigate('Decks');
                        }}>
                            <Library size={16} color={colors.bg} />
                            <Text style={styles.headerBtnText}>Destelerim</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.headerBtn, styles.sentenceDecksBtn, { flexDirection: 'row', alignItems: 'center', gap: 6 }]} onPress={() => {
                            if (!user) { requestLogin(); return; }
                            navigation.navigate('SentenceDecks');
                        }}>
                            <PenTool size={16} color={colors.bg} />
                            <Text style={styles.headerBtnText}>Cümlelerim</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.headerBtn, styles.settingsBtn, { flexDirection: 'row', alignItems: 'center', gap: 6 }]} onPress={() => {
                            if (!user) { requestLogin(); return; }
                            navigation.navigate('Settings');
                        }}>
                            <Settings size={16} color={colors.bg} />
                            <Text style={styles.headerBtnText}>Ayarlar</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {/* Mobile app name */}
                {IS_MOBILE && (
                    <Text style={styles.mobileBrand}>LinguScan</Text>
                )}

                {/* Profile Circle - Far Right */}
                <View style={{ zIndex: 999, flexDirection: 'row', alignItems: 'center', gap: 8, position: 'relative' }}>
                    <TouchableOpacity
                        style={styles.profileBtn}
                        onPress={() => {
                            if (user) {
                                setProfileMenuOpen(!profileMenuOpen);
                            } else {
                                setLoginModalVisible(true);
                            }
                        }}
                    >
                        <Text style={styles.profileText}>{user ? user.username.charAt(0).toUpperCase() : '?'}</Text>
                    </TouchableOpacity>

                    {profileMenuOpen && user && (
                        <View style={styles.profileDropdown}>
                            <TouchableOpacity
                                style={[styles.dropdownItem, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}
                                onPress={() => { setProfileMenuOpen(false); navigation.navigate('ProfileDetails'); }}
                            >
                                <User size={18} color={colors.textPrimary} />
                                <Text style={styles.dropdownItemText}>Profil Ayrıntıları</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.dropdownItem, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}
                                onPress={() => { setProfileMenuOpen(false); logout(); }}
                            >
                                <LogOut size={18} color="#E91429" />
                                <Text style={[styles.dropdownItemText, { color: '#E91429' }]}>Çıkış Yap</Text>
                            </TouchableOpacity>
                        </View>
                    )}
                </View>
            </View>

            <View style={styles.mainRow}>
                {imageUri && (
                    <View style={styles.filterPanel}>
                        <TouchableOpacity
                            style={[
                                styles.filterBtn,
                                viewMode === 'words' && styles.filterBtnActiveWords,
                            ]}
                            onPress={() => setViewMode('words')}
                            activeOpacity={0.7}
                        >
                            <Type size={22} color={viewMode === 'words' ? '#fff' : '#888'} style={{ marginBottom: 4 }} />
                            <Text style={[
                                styles.filterLabel,
                                viewMode === 'words' && styles.filterLabelActive,
                            ]}>Kelimeler</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[
                                styles.filterBtn,
                                viewMode === 'sentences' && styles.filterBtnActiveSentences,
                            ]}
                            onPress={() => setViewMode('sentences')}
                            activeOpacity={0.7}
                        >
                            <AlignLeft size={22} color={viewMode === 'sentences' ? '#fff' : '#888'} style={{ marginBottom: 4 }} />
                            <Text style={[
                                styles.filterLabel,
                                viewMode === 'sentences' && styles.filterLabelActive,
                            ]}>Cümleler</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[
                                styles.filterBtn,
                                viewMode === 'fulltext' && styles.filterBtnActiveFulltext,
                            ]}
                            onPress={() => setViewMode('fulltext')}
                            activeOpacity={0.7}
                        >
                            <FileText size={22} color={viewMode === 'fulltext' ? '#fff' : '#888'} style={{ marginBottom: 4 }} />
                            <Text style={[
                                styles.filterLabel,
                                viewMode === 'fulltext' && styles.filterLabelActive,
                            ]}>Bütün Metin</Text>
                        </TouchableOpacity>
                    </View>
                )}

                <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingBottom: 40 }}>
                    {(!imageUri && loading) && <ActivityIndicator size="large" color={colors.primary} style={styles.loader} />}

                    {imageUri && (
                        <View style={{ height: Math.max(420, SCREEN_HEIGHT - 160) }}>
                            <ImageOCRViewer
                                imageUri={imageUri}
                                ocrData={ocrData}
                                onWordPress={handleTextPress}
                                onSentencePress={handleSentencePress}
                                viewMode={viewMode}
                                onViewModeChange={setViewMode}
                                zoomScale={zoomScale}
                            />
                            {loading && (
                                <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', zIndex: 10 }]}>
                                    <ActivityIndicator size="large" color={colors.primary} />
                                    <Text style={{ color: '#fff', marginTop: 12, fontWeight: 'bold', fontSize: 16 }}>Metinler taranıyor...</Text>
                                </View>
                            )}
                        </View>
                    )}

                    {!imageUri && !loading && (
                        <View style={[styles.placeholder, { minHeight: IS_MOBILE ? 300 : 360, paddingVertical: 40 }]}>
                            <ImageIcon size={IS_MOBILE ? 52 : 64} color={colors.textMuted} style={{ marginBottom: 16 }} />
                            <Text style={styles.placeholderText}>Kelime öğrenmek için bir görsel seç</Text>
                            <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center', marginTop: 8, marginBottom: 22 }}>
                                {Platform.OS === 'web'
                                    ? 'Bir görsel yükleyebilir veya ekran görüntüsünü Ctrl+V ile doğrudan yapıştırabilirsin.'
                                    : 'Galerinden bir fotoğraf seç veya kameranla kitap sayfası tara.'}
                            </Text>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
                                <TouchableOpacity
                                    style={[styles.headerBtn, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 20 }]}
                                    onPress={pickImage}
                                >
                                    <ImagePlus size={18} color={colors.bg} />
                                    <Text style={[styles.headerBtnText, { fontSize: 14 }]}>Görsel Seç</Text>
                                </TouchableOpacity>

                                {Platform.OS !== 'web' ? (
                                    <TouchableOpacity
                                        style={[styles.headerBtn, styles.decksBtn, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 20 }]}
                                        onPress={() => void takePhoto()}
                                    >
                                        <Camera size={18} color={colors.bg} />
                                        <Text style={[styles.headerBtnText, { fontSize: 14 }]}>Kamera ile Tara</Text>
                                    </TouchableOpacity>
                                ) : (
                                    <TouchableOpacity
                                        style={{
                                            flexDirection: 'row', alignItems: 'center', gap: 8,
                                            paddingVertical: 12, paddingHorizontal: 20,
                                            borderRadius: radius.full, borderWidth: 1.5,
                                            borderColor: colors.primary, backgroundColor: colors.primaryDim,
                                        }}
                                        onPress={() => void loadDemoSample()}
                                    >
                                        <Sparkles size={17} color={colors.primary} />
                                        <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 14 }}>Örnek Görselle Dene</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>
                    )}

                    {/* ── Özellikler ─────────────────────────────── */}
                    <View style={featureCardStyles.section}>

                        {/* Kart 1 — Kelime Kütüphanesi */}
                        <View style={[featureCardStyles.card, { borderColor: 'rgba(181,225,139,0.25)' }]}>
                            <View style={[featureCardStyles.iconBox, { backgroundColor: 'rgba(181,225,139,0.12)' }]}>
                                <BookOpen size={26} color={colors.primary} />
                            </View>
                            <View style={featureCardStyles.cardBody}>
                                <Text style={featureCardStyles.cardTitle}>Kelime Kütüphanesi</Text>
                                <Text style={featureCardStyles.cardDesc}>
                                    Tüm destelerindeki kartları tek bir ekranda görüntüle, ara ve filtrele.
                                </Text>
                            </View>
                            <TouchableOpacity
                                style={[featureCardStyles.goBtn, { backgroundColor: 'rgba(181,225,139,0.15)', borderColor: 'rgba(181,225,139,0.35)' }]}
                                onPress={() => {
                                    if (!user) { requestLogin(); return; }
                                    navigation.navigate('VocabularyLibrary');
                                }}
                                activeOpacity={0.7}
                            >
                                <ChevronRight size={18} color={colors.primary} />
                            </TouchableOpacity>
                        </View>

                        {/* Kart 2 — İstatistikler */}
                        <View style={[featureCardStyles.card, { borderColor: 'rgba(240,255,194,0.25)' }]}>
                            <View style={[featureCardStyles.iconBox, { backgroundColor: 'rgba(240,255,194,0.10)' }]}>
                                <BarChart2 size={26} color={colors.secondary} />
                            </View>
                            <View style={featureCardStyles.cardBody}>
                                <Text style={featureCardStyles.cardTitle}>İstatistikler</Text>
                                <Text style={featureCardStyles.cardDesc}>
                                    Öğrenme grafiklerin, quiz başarı oranların ve haftalık ilerleme verilerin.
                                </Text>
                            </View>
                            <TouchableOpacity
                                style={[featureCardStyles.goBtn, { backgroundColor: 'rgba(240,255,194,0.12)', borderColor: 'rgba(240,255,194,0.30)' }]}
                                onPress={() => {
                                    if (!user) { requestLogin(); return; }
                                    navigation.navigate('Stats');
                                }}
                                activeOpacity={0.7}
                            >
                                <ChevronRight size={18} color={colors.secondary} />
                            </TouchableOpacity>
                        </View>

                        {/* Kart 3 — Okuma Modu */}
                        <View style={[featureCardStyles.card, { borderColor: 'rgba(234,230,188,0.25)' }]}>
                            <View style={[featureCardStyles.iconBox, { backgroundColor: 'rgba(234,230,188,0.10)' }]}>
                                <FileText size={26} color={colors.tertiary} />
                            </View>
                            <View style={featureCardStyles.cardBody}>
                                <Text style={featureCardStyles.cardTitle}>Okuma Modu</Text>
                                <Text style={featureCardStyles.cardDesc}>
                                    Görselden çıkarılan metni oku; kelimelere dokunarak anlamlarını öğren.
                                </Text>
                            </View>
                            <TouchableOpacity
                                style={[featureCardStyles.goBtn, { backgroundColor: 'rgba(234,230,188,0.10)', borderColor: 'rgba(234,230,188,0.28)' }]}
                                onPress={() => navigation.navigate('ReadingMode')}
                                activeOpacity={0.7}
                            >
                                <ChevronRight size={18} color={colors.tertiary} />
                            </TouchableOpacity>
                        </View>
                    </View>

                    <View style={styles.footer}>
                        <Text style={styles.footerText}>LinguScan © 2026</Text>
                    </View>
                </ScrollView>
            </View>

            {/* ── Toast notification ──────────────────── */}
            {toast && (
                <View style={[styles.toast, toast.success ? styles.toastSuccess : styles.toastError, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                    {toast.success ? <Check size={18} color="#fff" /> : <X size={18} color="#fff" />}
                    <Text style={styles.toastText}>{toast.message}</Text>
                </View>
            )}

            {/* ── Translation Card Modal ──────────────── */}
            <Modal visible={translationVisible} transparent animationType="slide" onRequestClose={() => setTranslationVisible(false)}>
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        {!!translation.provider && !translation.loadingTranslation && (
                            <Text style={styles.providerBadge}>{translation.provider}</Text>
                        )}
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, gap: 12 }}>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.originalText, { marginBottom: 2 }]}>{selectedText}</Text>
                                {!!translation.phonetic && (
                                    <Text style={{ fontSize: 13, color: colors.textMuted }}>{translation.phonetic}</Text>
                                )}
                            </View>
                            <TouchableOpacity
                                style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryDim, alignItems: 'center', justifyContent: 'center' }}
                                onPress={() => void speakText(selectedText, 'en', translation.audioUrl)}
                                accessibilityLabel="Kelimeyi seslendir"
                            >
                                <Volume2 size={20} color={colors.primary} />
                            </TouchableOpacity>
                        </View>

                        {translation.loadingTranslation ? (
                            <View style={{ alignItems: 'center', marginVertical: 24 }}>
                                <ActivityIndicator color="#1DB954" />
                                <Text style={{ color: '#888', marginTop: 8, fontSize: 13 }}>Çeviri yapılıyor...</Text>
                            </View>
                        ) : (
                            <View style={styles.translationBox}>
                                <Text style={styles.translationText}>{translation.t}</Text>

                                {translation.loadingEnrich ? (
                                    <View style={{ marginTop: 12 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                                            <ActivityIndicator size="small" color="#888" />
                                            <Text style={{ color: '#888', fontSize: 13 }}>Anlam verisi geliyor...</Text>
                                        </View>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                            <ActivityIndicator size="small" color="#888" />
                                            <Text style={{ color: '#888', fontSize: 13 }}>Örnek cümle üretiliyor...</Text>
                                        </View>
                                    </View>
                                ) : (
                                    <>
                                        {!!translation.m && <Text style={styles.meaningText}>{translation.m}</Text>}
                                        {!!translation.example && (
                                            <View style={styles.exampleContainer}>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                                                    <BookOpen size={14} color={colors.textMuted} />
                                                    <Text style={[styles.exampleLabel, { marginBottom: 0 }]}>Örnek cümle</Text>
                                                </View>
                                                <HighlightedSentence sentence={translation.example} highlight={selectedText} />
                                            </View>
                                        )}
                                    </>
                                )}
                            </View>
                        )}

                        <View style={styles.modalButtons}>
                            <TouchableOpacity
                                style={[styles.btn, styles.addBtn]}
                                onPress={() => openDeckPicker(false)}
                                disabled={translation.loadingTranslation}
                            >
                                <Text style={styles.btnText}>+ Desteye Ekle</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.btn, styles.closeBtn]}
                                onPress={() => setTranslationVisible(false)}
                            >
                                <Text style={styles.closeBtnText}>Kapat</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* ── Sentence Translation Card Modal ──────────────── */}
            <Modal visible={sentenceTranslationVisible} transparent animationType="slide" onRequestClose={() => setSentenceTranslationVisible(false)}>
                <View style={styles.sentenceModalOverlay}>
                    <View style={styles.sentenceModalContent}>
                        {!!translation.provider && !translation.loadingTranslation && (
                            <Text style={styles.providerBadge}>{translation.provider}</Text>
                        )}

                        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 6 }}>
                            <TouchableOpacity
                                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.full, backgroundColor: colors.primaryDim }}
                                onPress={() => void speakText(selectedText, 'en')}
                            >
                                <Volume2 size={15} color={colors.primary} />
                                <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>Dinle</Text>
                            </TouchableOpacity>
                        </View>

                        <View style={styles.sentenceTextContainer}>
                            <ScrollView style={styles.sentenceOriginalScroll}>
                                <Text style={styles.sentenceOriginalText}>{selectedText}</Text>
                            </ScrollView>

                            {translation.loadingTranslation ? (
                                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 8 }}>
                                    <ActivityIndicator color="#1DB954" size="large" />
                                    <Text style={{ color: '#888', fontSize: 13 }}>Çeviri yapılıyor...</Text>
                                </View>
                            ) : (
                                <ScrollView style={styles.sentenceTranslationScroll}>
                                    <View style={styles.sentenceTranslationBox}>
                                        <Text style={styles.sentenceTranslationText}>{translation.t}</Text>
                                    </View>
                                </ScrollView>
                            )}
                        </View>

                        <View style={styles.modalButtons}>
                            <TouchableOpacity
                                style={[styles.btn, styles.addBtn]}
                                onPress={() => openDeckPicker(true)}
                                disabled={translation.loadingTranslation}
                            >
                                <Text style={styles.btnText}>+ Desteye Ekle</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.btn, styles.closeBtn]}
                                onPress={() => setSentenceTranslationVisible(false)}
                            >
                                <Text style={styles.closeBtnText}>Kapat</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* ── Deck Picker Modal ───────────────────── */}
            <Modal visible={deckPickerVisible} transparent animationType="slide" onRequestClose={() => setDeckPickerVisible(false)}>
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>Hangi desteye ekleyelim?</Text>

                        {fetchingDecks ? (
                            <ActivityIndicator color="#1DB954" style={{ marginVertical: 24 }} />
                        ) : decks.length === 0 ? (
                            <View style={styles.noDeckContainer}>
                                <Text style={styles.noDeckText}>
                                    Henüz desten yok.{'\n'}
                                    Önce "Destelerim" ekranından bir deste oluştur.
                                </Text>
                                <TouchableOpacity
                                    style={[styles.btn, styles.addBtn, { marginTop: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }]}
                                    onPress={() => { setDeckPickerVisible(false); navigation.navigate('Decks'); }}
                                >
                                    <Library size={18} color={colors.bg} />
                                    <Text style={styles.btnText}>Destelerime Git</Text>
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <FlatList
                                data={decks}
                                keyExtractor={(d) => d.id.toString()}
                                style={{ maxHeight: 300 }}
                                renderItem={({ item, index }) => (
                                    <TouchableOpacity
                                        style={styles.deckOption}
                                        onPress={() => addToSelectedDeck(item, false)}
                                        disabled={addingCard}
                                    >
                                        <View style={[styles.deckDot, { backgroundColor: COVER_COLORS[index % COVER_COLORS.length] }]} />
                                        <Text style={styles.deckOptionText}>{item.name}</Text>
                                        {addingCard && <ActivityIndicator size="small" color="#fff" />}
                                    </TouchableOpacity>
                                )}
                            />
                        )}

                        <TouchableOpacity
                            style={[styles.btn, styles.closeBtn, { marginTop: 16 }]}
                            onPress={() => setDeckPickerVisible(false)}
                        >
                            <Text style={styles.closeBtnText}>İptal</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* ── Sentence Deck Picker Modal ───────────────────── */}
            <Modal visible={sentenceDeckPickerVisible} transparent animationType="slide" onRequestClose={() => setSentenceDeckPickerVisible(false)}>
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>Hangi cümle destesine ekleyelim?</Text>

                        {fetchingDecks ? (
                            <ActivityIndicator color="#1DB954" style={{ marginVertical: 24 }} />
                        ) : sentenceDecks.length === 0 ? (
                            <View style={styles.noDeckContainer}>
                                <Text style={styles.noDeckText}>
                                    Henüz cümle destesi yok.{'\n'}
                                    Önce "Cümlelerim" ekranından bir deste oluştur.
                                </Text>
                                <TouchableOpacity
                                    style={[styles.btn, styles.addBtn, { marginTop: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }]}
                                    onPress={() => { setSentenceDeckPickerVisible(false); navigation.navigate('SentenceDecks'); }}
                                >
                                    <Library size={18} color={colors.bg} />
                                    <Text style={styles.btnText}>Cümlelerime Git</Text>
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <FlatList
                                data={sentenceDecks}
                                keyExtractor={(d) => d.id.toString()}
                                style={{ maxHeight: 300 }}
                                renderItem={({ item, index }) => (
                                    <TouchableOpacity
                                        style={styles.deckOption}
                                        onPress={() => addToSelectedDeck(item, true)}
                                        disabled={addingCard}
                                    >
                                        <View style={[styles.deckDot, { backgroundColor: COVER_COLORS[index % COVER_COLORS.length] }]} />
                                        <Text style={styles.deckOptionText}>{item.name}</Text>
                                        {addingCard && <ActivityIndicator size="small" color="#fff" />}
                                    </TouchableOpacity>
                                )}
                            />
                        )}

                        <TouchableOpacity
                            style={[styles.btn, styles.closeBtn, { marginTop: 16 }]}
                            onPress={() => setSentenceDeckPickerVisible(false)}
                        >
                            <Text style={styles.closeBtnText}>İptal</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* ── Gallery Modal ────────────────────────────── */}
            <Modal visible={galleryVisible} transparent animationType="slide" onRequestClose={() => setGalleryVisible(false)}>
                <View style={styles.galleryOverlay}>
                    <View style={styles.galleryContent}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <ImageIcon size={24} color={colors.textPrimary} />
                            <Text style={[styles.galleryTitle, { marginBottom: 0 }]}>Galeri</Text>
                        </View>
                        <Text style={styles.gallerySubtitle}>Son yüklenen görseller</Text>

                        {gallery.length === 0 ? (
                            <View style={styles.galleryEmpty}>
                                <Text style={styles.galleryEmptyText}>Henüz görsel yüklenmedi.</Text>
                            </View>
                        ) : (
                            <ScrollView contentContainerStyle={styles.galleryGrid}>
                                {gallery.map((item, idx) => (
                                    <TouchableOpacity
                                        key={idx}
                                        style={styles.galleryItem}
                                        onPress={() => selectFromGallery(item)}
                                        activeOpacity={0.7}
                                    >
                                        <Image
                                            source={{ uri: item.base64 }}
                                            style={styles.galleryThumb}
                                            resizeMode="cover"
                                        />
                                        <Text style={styles.galleryDate}>
                                            {new Date(item.timestamp).toLocaleDateString('tr-TR')}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>
                        )}

                        <TouchableOpacity
                            style={[styles.btn, styles.closeBtn, { marginTop: 16 }]}
                            onPress={() => setGalleryVisible(false)}
                        >
                            <Text style={styles.closeBtnText}>Kapat</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
            {/* ── Zoom Controls ────────────────────────────── */}
            {/* ── Animated Floating Zoom Tools ──────────────────── */}
            <View style={styles.floatingToolsContainer}>
                {/* String 1 (+) */}
                <Animated.View style={[styles.stringLine, {
                    width: 92,
                    transformOrigin: 'left' as any,
                    transform: [{ rotate: '-119.3deg' }, { scaleX: animation }]
                }]} />
                
                {/* String 2 (-) */}
                <Animated.View style={[styles.stringLine, {
                    width: 90,
                    transformOrigin: 'left' as any,
                    transform: [{ rotate: '-160.5deg' }, { scaleX: animation }]
                }]} />

                {/* Sat 1 (+) */}
                <Animated.View style={[styles.satelliteBtnWrapper, { transform: [{ translateX: sat1X }, { translateY: sat1Y }, { scale: animation }] }]}>
                    <TouchableOpacity
                        style={[styles.zoomBtn, (!imageUri || zoomScale >= 3) && styles.zoomBtnDisabled]}
                        disabled={!imageUri || zoomScale >= 3}
                        onPress={() => setZoomScale(prev => Math.min(3, prev + 0.25))}
                    >
                        <Text style={styles.zoomBtnText}>+</Text>
                    </TouchableOpacity>
                </Animated.View>

                {/* Sat 2 (-) */}
                <Animated.View style={[styles.satelliteBtnWrapper, { transform: [{ translateX: sat2X }, { translateY: sat2Y }, { scale: animation }] }]}>
                    <TouchableOpacity
                        style={[styles.zoomBtn, (!imageUri || zoomScale <= 1) && styles.zoomBtnDisabled]}
                        disabled={!imageUri || zoomScale <= 1}
                        onPress={() => setZoomScale(prev => Math.max(1, prev - 0.25))}
                    >
                        <Text style={styles.zoomBtnText}>-</Text>
                    </TouchableOpacity>
                </Animated.View>

                {/* Main Tool Button */}
                <TouchableOpacity style={styles.mainToolBtn} onPress={toggleTools} activeOpacity={0.8}>
                    <Animated.View style={[{
                        transform: [{ rotate: animation.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }]
                    }]}>
                        {toolsOpen ? <X size={24} color={colors.bg} /> : <Wrench size={24} color={colors.bg} />}
                    </Animated.View>
                </TouchableOpacity>
            </View>

            {/* Auth Modal */}
            <LoginModal 
                visible={loginModalVisible} 
                onClose={() => setLoginModalVisible(false)} 
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    mainRow: {
        flex: 1,
        flexDirection: 'row',
        width: '100%',
    },
    filterPanel: {
        width: 90,
        backgroundColor: '#1a1a1a',
        paddingVertical: 16,
        paddingHorizontal: 6,
        justifyContent: 'center',
        alignItems: 'center',
        gap: 10,
        borderRightWidth: 1,
        borderRightColor: '#2a2a2a',
    },
    filterBtn: {
        width: 78,
        paddingVertical: 12,
        paddingHorizontal: 4,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#252525',
        borderWidth: 1.5,
        borderColor: '#333',
    },
    filterBtnActiveWords: {
        backgroundColor: 'rgba(0, 150, 255, 0.15)',
        borderColor: 'rgba(0, 150, 255, 0.85)',
    },
    filterBtnActiveSentences: {
        backgroundColor: 'rgba(255, 140, 0, 0.15)',
        borderColor: 'rgba(255, 140, 0, 0.85)',
    },
    filterBtnActiveFulltext: {
        backgroundColor: 'rgba(29, 185, 84, 0.15)',
        borderColor: 'rgba(29, 185, 84, 0.85)',
    },
    filterLabel: {
        fontSize: 10,
        color: '#888',
        fontWeight: '600',
        textAlign: 'center',
    },
    filterLabelActive: {
        color: '#fff',
    },
    header: {
        flexDirection: 'row', alignItems: 'center',
        paddingVertical: IS_MOBILE ? 8 : 10, paddingHorizontal: IS_MOBILE ? 10 : 12,
        backgroundColor: colors.surface, zIndex: 100,
        borderBottomWidth: 1, borderBottomColor: colors.border,
    },
    mobileBrand: {
        flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '800',
        color: colors.primary, letterSpacing: 0.5,
    },
    headerBtns: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'nowrap' as const },
    hamburgerBtn: {
        width: 40, height: 40, borderRadius: radius.md,
        backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center',
    },
    hamburgerText: { fontSize: 20, color: colors.textPrimary },
    profileBtn: {
        width: 40, height: 40, borderRadius: 20,
        backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center',
    },
    profileText: { fontSize: 16, fontWeight: '800', color: colors.bg },
    dropdownMenu: {
        position: 'absolute', top: 46, left: 0,
        backgroundColor: colors.surface, borderRadius: radius.lg,
        paddingVertical: 6, minWidth: 160,
        shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 6 },
        zIndex: 999, elevation: 12,
        borderWidth: 1, borderColor: colors.border,
    },
    profileDropdown: {
        position: 'absolute', top: 46, right: 0,
        backgroundColor: colors.surface, borderRadius: radius.lg,
        paddingVertical: 6, minWidth: 180,
        shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 6 },
        zIndex: 999, elevation: 12,
        borderWidth: 1, borderColor: colors.border,
    },
    dropdownItem: { paddingVertical: 13, paddingHorizontal: 16 },
    dropdownItemText: { color: colors.textPrimary, fontSize: 15, fontWeight: '600' },
    headerBtn: { backgroundColor: colors.primary, paddingVertical: 9, paddingHorizontal: 15, borderRadius: radius.full },
    decksBtn: { backgroundColor: '#4A6FA8' },
    sentenceDecksBtn: { backgroundColor: '#5A8A7A' },
    settingsBtn: { backgroundColor: '#7A9CC0' },
    headerBtnText: { color: colors.bg, fontWeight: '700', fontSize: 13 },
    loader: { marginTop: 60 },
    placeholder: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
    placeholderEmoji: { fontSize: IS_MOBILE ? 56 : 72, marginBottom: 20 },
    placeholderText: { fontSize: IS_MOBILE ? 14 : 16, color: colors.textMuted, textAlign: 'center' },

    toast: {
        position: 'absolute', bottom: 40, left: 20, right: 20,
        padding: 16, borderRadius: radius.lg, zIndex: 9999,
        shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12,
    },
    toastSuccess: { backgroundColor: colors.success },
    toastError: { backgroundColor: colors.danger },
    toastText: { color: '#fff', fontWeight: '700', fontSize: 14, textAlign: 'center' },

    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
    modalContent: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: 28, position: 'relative' as const },
    providerBadge: {
        position: 'absolute' as const, top: 12, right: 16,
        fontSize: 10, color: colors.textMuted, fontWeight: '600' as const,
        letterSpacing: 0.8, textTransform: 'uppercase' as const,
    },
    modalTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginBottom: 16 },
    originalText: { fontSize: 20, fontWeight: '800', marginBottom: 16, color: colors.textPrimary },
    translationBox: { backgroundColor: colors.surfaceHigh, padding: 16, borderRadius: radius.md, marginBottom: 20 },
    translationText: { fontSize: 20, color: colors.primary, fontWeight: '700' },
    meaningText: { fontSize: 13, color: colors.textSecondary, marginTop: 10, fontStyle: 'italic' },
    exampleContainer: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
    exampleLabel: { fontSize: 11, color: colors.textMuted, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.8 },
    modalButtons: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    btn: { flex: 1, paddingVertical: 14, borderRadius: radius.md, alignItems: 'center' },
    addBtn: { backgroundColor: colors.primary },
    closeBtn: { backgroundColor: '#1E2D4A' },
    btnText: { color: colors.bg, fontWeight: '700', fontSize: 15 },
    closeBtnText: { color: colors.textPrimary, fontWeight: '700', fontSize: 15 },

    sentenceModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', flexDirection: 'row', justifyContent: 'flex-end' },
    sentenceModalContent: {
        backgroundColor: colors.surface,
        width: IS_MOBILE ? '100%' : (Platform.OS === 'web' ? 450 : '85%'),
        height: '100%',
        paddingHorizontal: IS_MOBILE ? 20 : 28,
        paddingTop: IS_MOBILE ? 48 : 60,
        paddingBottom: 40,
        justifyContent: 'center',
        position: 'relative' as const
    },
    sentenceTextContainer: { flex: 1, marginVertical: 10 },
    sentenceOriginalScroll: { flex: 1, marginBottom: 10 },
    sentenceTranslationScroll: { flex: 1 },
    sentenceOriginalText: { fontSize: 22, fontWeight: '800', color: colors.textPrimary, lineHeight: 32 },
    sentenceTranslationBox: { backgroundColor: colors.surfaceHigh, padding: 22, borderRadius: radius.lg, marginBottom: 10 },
    sentenceTranslationText: { fontSize: 20, color: colors.primary, fontWeight: '700', lineHeight: 30 },

    noDeckContainer: { alignItems: 'center', paddingVertical: 16 },
    noDeckText: { color: colors.textSecondary, textAlign: 'center', fontSize: 15, lineHeight: 24 },
    deckOption: {
        flexDirection: 'row', alignItems: 'center',
        paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border
    },
    deckDot: { width: 12, height: 12, borderRadius: 6, marginRight: 14 },
    deckOptionText: { flex: 1, fontSize: 16, color: colors.textPrimary, fontWeight: '600' },

    // Gallery styles
    galleryOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
    galleryContent: {
        backgroundColor: colors.surface, borderRadius: radius.xl,
        padding: IS_MOBILE ? 20 : 28,
        width: IS_MOBILE ? '95%' : (Platform.OS === 'web' ? 520 : '90%'),
        maxHeight: '85%',
        borderWidth: 1, borderColor: colors.border,
    },
    galleryTitle: { fontSize: 22, fontWeight: '800', color: colors.textPrimary, marginBottom: 4 },
    gallerySubtitle: { fontSize: 13, color: colors.textMuted, marginBottom: 20 },
    galleryEmpty: { paddingVertical: 40, alignItems: 'center' },
    galleryEmptyText: { color: colors.textMuted, fontSize: 15 },
    galleryGrid: {
        flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center',
    },
    galleryItem: {
        width: 130, borderRadius: radius.md, overflow: 'hidden',
        backgroundColor: colors.surfaceHigh, borderWidth: 1, borderColor: colors.border,
    },
    galleryThumb: { width: 130, height: 100, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md },
    galleryDate: { color: colors.textMuted, fontSize: 11, textAlign: 'center', paddingVertical: 8 },

    floatingToolsContainer: {
        position: 'absolute',
        bottom: 24,
        right: 24,
        width: 56,
        height: 56,
        zIndex: 200,
    },
    mainToolBtn: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000',
        shadowOpacity: 0.45,
        shadowRadius: 8,
        elevation: 8,
        zIndex: 202,
    },
    mainToolBtnIcon: {
        fontSize: 22,
        color: '#fff',
    },
    satelliteBtnWrapper: {
        position: 'absolute',
        width: 48,
        height: 48,
        left: 4,
        top: 4,
        zIndex: 201,
    },
    zoomBtn: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: colors.surfaceHigh,
        borderWidth: 1.5,
        borderColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000',
        shadowOpacity: 0.3,
        shadowRadius: 5,
        elevation: 5,
    },
    zoomBtnDisabled: {
        borderColor: colors.border,
        backgroundColor: colors.surface,
    },
    zoomBtnText: {
        fontSize: 24,
        color: '#fff',
        fontWeight: 'bold',
        lineHeight: 28,
    },
    stringLine: {
        position: 'absolute',
        height: 2,
        backgroundColor: colors.primary,
        left: 28,
        top: 27,
        zIndex: 200,
    },
    footer: {
        paddingVertical: 32,
        alignItems: 'center',
        justifyContent: 'center',
    },
    footerText: {
        color: colors.textMuted,
        fontSize: 14,
        fontWeight: '600',
    }
});

const featureCardStyles = StyleSheet.create({
    section: {
        paddingHorizontal: 16,
        paddingTop: 32,
        paddingBottom: 8,
        gap: 14,
    },
    sectionLabel: {
        fontSize: 11,
        fontWeight: '700',
        color: colors.textMuted,
        letterSpacing: 1.8,
        marginBottom: 4,
        paddingHorizontal: 2,
    },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#0B1120',
        borderRadius: 18,
        borderWidth: 1,
        padding: 16,
        gap: 14,
        // web shadow
        ...(Platform.OS === 'web' ? { boxShadow: '0 4px 24px rgba(0,0,0,0.35)' } as any : {}),
    },
    iconBox: {
        width: 52,
        height: 52,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
    cardBody: {
        flex: 1,
        gap: 6,
    },
    cardTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: colors.textPrimary,
    },
    cardDesc: {
        fontSize: 13,
        color: colors.textMuted,
        lineHeight: 19,
    },
    cardMeta: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginTop: 4,
    },
    metaPill: {
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderRadius: 20,
        paddingHorizontal: 10,
        paddingVertical: 3,
    },
    metaText: {
        fontSize: 11,
        color: colors.textMuted,
        fontWeight: '600',
    },
    goBtn: {
        width: 38,
        height: 38,
        borderRadius: 12,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
    },
});
