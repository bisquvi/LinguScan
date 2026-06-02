import React, { useContext, useState, useRef } from 'react';
import {
    View, Text, StyleSheet, TextInput, TouchableOpacity,
    Modal, ActivityIndicator, Dimensions, ScrollView, Platform
} from 'react-native';
import { WebView } from 'react-native-webview';
import { colors, radius } from '../theme';
import { AuthContext } from '../context/AuthContext';
import { apiClient } from '../api/client';
import { showAlert } from '../utils/alert';
import { BookOpen, Check, X } from 'lucide-react-native';

const { width: SCREEN_W, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Highlighted sentence component (same as UploadScreen)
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
interface Toast { message: string; success: boolean; }

const COVER_COLORS = [
    '#FF6B35', '#5B8CFF', '#3DD68C', '#A78BFA',
    '#FFB347', '#4ECDC4', '#FF6B9D', '#50E3C2',
];
export default function ReadingModeScreen() {
    const { user } = useContext(AuthContext);
    const [urlInput, setUrlInput] = useState('');
    const [currentUrl, setCurrentUrl] = useState<string | null>(null);

    React.useEffect(() => {
        if (Platform.OS === 'web') {
            const handleWebMessage = (event: MessageEvent) => {
                try {
                    const data = JSON.parse(event.data);
                    if (data.type === 'WORD_CLICK' && data.word) {
                        handleTextPress(data.word);
                    }
                } catch (e) {
                    // Yoksayılabilir hatalar (React devtools vb.)
                }
            };
            window.addEventListener('message', handleWebMessage);
            return () => window.removeEventListener('message', handleWebMessage);
        }
    }, []);

    const [selectedText, setSelectedText] = useState('');
    const [translation, setTranslation] = useState({
        t: '', m: '', example: '', provider: '',
        loadingTranslation: false, loadingEnrich: false,
    });
    const [translationVisible, setTranslationVisible] = useState(false);

    // Deck picker state
    const [deckPickerVisible, setDeckPickerVisible] = useState(false);
    const [decks, setDecks] = useState<Deck[]>([]);
    const [fetchingDecks, setFetchingDecks] = useState(false);
    const [addingCard, setAddingCard] = useState(false);
    const [toast, setToast] = useState<Toast | null>(null);

    const showToast = (message: string, success: boolean) => {
        setToast({ message, success });
        setTimeout(() => setToast(null), 3000);
    };

    const handleGo = () => {
        let finalUrl = urlInput.trim();
        if (!finalUrl) return;
        if (!finalUrl.startsWith('http://') && !finalUrl.startsWith('https://')) {
            finalUrl = 'https://' + finalUrl;
        }
        setCurrentUrl(finalUrl);
    };

    const handleMessage = async (event: any) => {
        try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.type === 'WORD_CLICK' && data.word) {
                handleTextPress(data.word);
            }
        } catch (e) {
            console.log('WebView Message Error:', e);
        }
    };

    const handleTextPress = async (text: string) => {
        const cleanText = text.replace(/[^a-zA-ZçğıöşüÇĞIÖŞÜ]/g, '');
        if (!cleanText) return;

        const capitalizedText = cleanText.charAt(0).toUpperCase() + cleanText.slice(1).toLowerCase();

        setSelectedText(capitalizedText);
        setTranslation({ t: '', m: '', example: '', provider: '', loadingTranslation: true, loadingEnrich: false });
        setTranslationVisible(true);

        try {
            const resp = await apiClient.post('/translate/quick', { text: capitalizedText, is_word: true });
            setTranslation(prev => ({
                ...prev,
                t: resp.data.translation,
                provider: resp.data.provider_used ?? '',
                loadingTranslation: false,
                loadingEnrich: true,
            }));

            // Enrich (meaning & example)
            const enrichResp = await apiClient.post('/translate/enrich', { text: capitalizedText, is_word: true });
            setTranslation(prev => ({
                ...prev,
                m: enrichResp.data.meaning ?? '',
                example: enrichResp.data.example ?? '',
                loadingEnrich: false,
            }));
        } catch {
            setTranslation(prev => ({ ...prev, t: 'Çeviri başarısız', loadingTranslation: false, loadingEnrich: false }));
        }
    };

    const openDeckPicker = async () => {
        if (!user) {
            showAlert('Giriş Gerekli', 'Bu işlem için lütfen giriş yapınız.');
            return;
        }

        setFetchingDecks(true);
        setDeckPickerVisible(true);
        try {
            const resp = await apiClient.get('/decks/');
            setDecks(resp.data);
        } catch {
            showToast('Desteler yüklenemedi.', false);
            setDeckPickerVisible(false);
        } finally {
            setFetchingDecks(false);
        }
    };

    const addToSelectedDeck = async (deck: Deck) => {
        setAddingCard(true);
        try {
            await apiClient.post(`/decks/${deck.id}/cards`, {
                front: selectedText,
                back: translation.t,
                context: translation.m,
            });
            setDeckPickerVisible(false);
            setTranslationVisible(false);
            showToast(`"${selectedText}" → "${deck.name}" destesine eklendi!`, true);
        } catch {
            showToast('Kart eklenemedi. Lütfen tekrar dene.', false);
        } finally {
            setAddingCard(false);
        }
    };

    return (
        <View style={styles.container}>
            {/* Top Bar */}
            <View style={styles.topBar}>
                <TextInput
                    style={styles.urlInput}
                    placeholder="Okumak için bir URL girin (Örneğin bir haber sitesi veya blog sayfası vb.)..."
                    placeholderTextColor="#888"
                    value={urlInput}
                    onChangeText={setUrlInput}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    onSubmitEditing={handleGo}
                />
                <TouchableOpacity style={styles.goBtn} onPress={handleGo}>
                    <Text style={styles.goBtnText}>Git</Text>
                </TouchableOpacity>
            </View>

            {/* WebView / Iframe Container */}
            <View style={styles.webContainer}>
                {currentUrl ? (
                    Platform.OS === 'web' ? (
                        <iframe
                            src={`${apiClient.defaults.baseURL}/reading/fetch?url=${encodeURIComponent(currentUrl)}`}
                            style={{ flex: 1, width: '100%', height: '100%', border: 'none', borderRadius: 16 }}
                            title="Reading Mode Proxy"
                        />
                    ) : (
                        <WebView
                            source={{ uri: `${apiClient.defaults.baseURL}/reading/fetch?url=${encodeURIComponent(currentUrl)}` }}
                            style={{ flex: 1, borderRadius: 16 }}
                            onMessage={handleMessage}
                            javaScriptEnabled={true}
                            domStorageEnabled={true}
                        />
                    )
                ) : (
                    <View style={styles.placeholder}>
                        <BookOpen size={48} color={colors.tertiary} style={{ marginBottom: 16 }} />
                        <Text style={styles.placeholderText}>Orijinal sitelerde çeviri yaparak okuyun!</Text>
                        <Text style={[styles.placeholderText, { fontSize: 14, color: '#888', marginTop: 8 }]}>Örn: wikipedia.org, bbc.com</Text>
                    </View>
                )}
            </View>

            {/* Toast */}
            {toast && (
                <View style={[styles.toast, toast.success ? styles.toastSuccess : styles.toastError, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                    {toast.success ? <Check size={18} color="#fff" /> : <X size={18} color="#fff" />}
                    <Text style={styles.toastText}>{toast.message}</Text>
                </View>
            )}

            {/* Translation Modal */}
            <Modal visible={translationVisible} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        {!!translation.provider && !translation.loadingTranslation && (
                            <Text style={styles.providerBadge}>{translation.provider}</Text>
                        )}
                        <Text style={styles.originalText}>{selectedText}</Text>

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
                                onPress={openDeckPicker}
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

            {/* Deck Picker Modal */}
            <Modal visible={deckPickerVisible} transparent animationType="slide">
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
                            </View>
                        ) : (
                            <ScrollView style={styles.deckList} showsVerticalScrollIndicator={false}>
                                {decks.map((deck, idx) => (
                                    <TouchableOpacity
                                        key={deck.id}
                                        style={styles.deckOption}
                                        onPress={() => addToSelectedDeck(deck)}
                                        disabled={addingCard}
                                    >
                                        <View style={[styles.deckDot, { backgroundColor: COVER_COLORS[idx % COVER_COLORS.length] }]} />
                                        <Text style={styles.deckOptionText}>{deck.name}</Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>
                        )}

                        <TouchableOpacity
                            style={[styles.btn, styles.closeBtn, { marginTop: 12 }]}
                            onPress={() => setDeckPickerVisible(false)}
                        >
                            <Text style={styles.closeBtnText}>İptal</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.bg,
    },
    topBar: {
        flexDirection: 'row',
        padding: 12,
        backgroundColor: colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        alignItems: 'center',
        gap: 8,
    },
    urlInput: {
        flex: 1,
        height: 40,
        backgroundColor: colors.bg,
        borderRadius: radius.md,
        paddingHorizontal: 12,
        color: colors.textPrimary,
        borderWidth: 1,
        borderColor: colors.border,
    },
    goBtn: {
        backgroundColor: colors.primary,
        height: 40,
        paddingHorizontal: 16,
        borderRadius: radius.md,
        justifyContent: 'center',
        alignItems: 'center',
    },
    goBtnText: {
        color: '#fff',
        fontWeight: 'bold',
    },
    webContainer: {
        flex: 1,
        margin: '7.5%', // Yüzde 15 küçültme (her iki yandan 7.5%)
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.border,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.4,
        shadowRadius: 24,
        elevation: 10,
    },
    placeholder: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
    },
    placeholderText: {
        color: colors.textMuted,
        fontSize: 16,
        textAlign: 'center',
    },

    // --- Modal Styles ---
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

    // --- Deck Picker ---
    noDeckContainer: { alignItems: 'center', paddingVertical: 16 },
    noDeckText: { color: colors.textSecondary, textAlign: 'center', fontSize: 15, lineHeight: 24 },
    deckList: { maxHeight: 300, marginBottom: 12 },
    deckOption: {
        flexDirection: 'row', alignItems: 'center',
        paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border
    },
    deckDot: { width: 12, height: 12, borderRadius: 6, marginRight: 14 },
    deckOptionText: { flex: 1, fontSize: 16, color: colors.textPrimary, fontWeight: '600' },

    // --- Toast ---
    toast: {
        position: 'absolute',
        bottom: 100,
        alignSelf: 'center',
        paddingHorizontal: 20,
        paddingVertical: 12,
        borderRadius: 24,
        elevation: 5,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowOffset: { width: 0, height: 2 },
    },
    toastSuccess: {
        backgroundColor: '#1DB954',
    },
    toastError: {
        backgroundColor: '#E91429',
    },
    toastText: {
        color: '#fff',
        fontWeight: '600',
        fontSize: 14,
    },
});
