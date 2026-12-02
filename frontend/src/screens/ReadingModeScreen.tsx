import React, { useContext, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { BookOpen, Check, FileText, Globe, Sparkles, Volume2, X } from 'lucide-react-native';

import { apiClient } from '../api/client';
import LoginModal from '../components/LoginModal';
import { AuthContext } from '../context/AuthContext';
import { colors, radius, spacing } from '../theme';
import { showAlert } from '../utils/alert';
import { speakText } from '../utils/speech';

function HighlightedSentence({ sentence, highlight }: { sentence: string; highlight: string }) {
    const tokens = sentence.split(' ');
    const needle = highlight.toLowerCase().replace(/[^a-z']/g, '');
    return (
        <Text style={exampleSentenceStyle}>
            {tokens.map((token, i) => {
                const clean = token.toLowerCase().replace(/[^a-z']/g, '');
                const isMatch = !!needle && clean === needle;
                return (
                    <Text key={i} style={isMatch ? highlightStyle : plainTokenStyle}>
                        {token}
                        {i < tokens.length - 1 ? ' ' : ''}
                    </Text>
                );
            })}
        </Text>
    );
}

const exampleSentenceStyle = { fontSize: 14, color: '#EAE6BC', lineHeight: 22 };
const highlightStyle = { color: '#B5E18B', fontWeight: '700' as const };
const plainTokenStyle = { color: '#EAE6BC' };

interface Deck {
    id: number;
    name: string;
}
interface Toast {
    message: string;
    success: boolean;
}

const SAMPLE_ARTICLE =
    "Learning a new language becomes effortless when you read stories that genuinely spark your curiosity. Instead of memorizing isolated vocabulary lists, encountering words in authentic context helps your brain retain their subtle nuances. Tap any word in this paragraph to hear its pronunciation, discover its meaning, and save it to your spaced repetition deck.";

const COVER_COLORS = [
    '#FF6B35', '#5B8CFF', '#3DD68C', '#A78BFA',
    '#FFB347', '#4ECDC4', '#FF6B9D', '#50E3C2',
];

export default function ReadingModeScreen() {
    const { user } = useContext(AuthContext);
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const [activeTab, setActiveTab] = useState<'url' | 'paste'>('url');
    const [readerMode, setReaderMode] = useState(false);
    const [urlInput, setUrlInput] = useState('');
    const [fetchedHtml, setFetchedHtml] = useState<string | null>(null);
    const [loadingPage, setLoadingPage] = useState(false);
    const [pageError, setPageError] = useState<string | null>(null);

    // Paste-text mode state
    const [pasteDraft, setPasteDraft] = useState('');
    const [activePasteText, setActivePasteText] = useState('');

    const iframeRef = useRef<any>(null);

    const [selectedText, setSelectedText] = useState('');
    const [selectedContextSentence, setSelectedContextSentence] = useState('');
    const [translation, setTranslation] = useState({
        t: '',
        m: '',
        example: '',
        provider: '',
        phonetic: '' as string | null,
        audioUrl: '' as string | null,
        loadingTranslation: false,
        loadingEnrich: false,
    });
    const [translationVisible, setTranslationVisible] = useState(false);
    const [loginModalVisible, setLoginModalVisible] = useState(false);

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

    const handleTextPress = async (text: string, contextSentence = '') => {
        // Keep internal apostrophes & hyphens (e.g. don't, well-known)
        const cleanText = text
            .trim()
            .replace(/^[^A-Za-zÀ-ÖØ-öø-ÿçğıöşüÇĞIÖŞÜ]+|[^A-Za-zÀ-ÖØ-öø-ÿçğıöşüÇĞIÖŞÜ]+$/g, '');
        if (!cleanText) return;

        const capitalizedText = cleanText.charAt(0).toUpperCase() + cleanText.slice(1).toLowerCase();

        setSelectedText(capitalizedText);
        setSelectedContextSentence(contextSentence);
        setTranslation({
            t: '',
            m: '',
            example: '',
            provider: '',
            phonetic: null,
            audioUrl: null,
            loadingTranslation: true,
            loadingEnrich: false,
        });
        setTranslationVisible(true);

        try {
            const resp = await apiClient.post('/translate/quick', { text: capitalizedText, is_word: true });
            setTranslation((prev) => ({
                ...prev,
                t: resp.data.translation,
                provider: resp.data.provider_used ?? '',
                loadingTranslation: false,
                loadingEnrich: true,
            }));
        } catch {
            setTranslation((prev) => ({
                ...prev,
                t: 'Çeviri başarısız',
                loadingTranslation: false,
                loadingEnrich: false,
            }));
            return;
        }

        // Separate try/catch so enrich failures NEVER wipe out the already-loaded translation
        try {
            const enrichResp = await apiClient.post('/translate/enrich', { text: capitalizedText, is_word: true });
            setTranslation((prev) => ({
                ...prev,
                m: enrichResp.data.meaning ?? '',
                example: enrichResp.data.example ?? '',
                phonetic: enrichResp.data.phonetic ?? null,
                audioUrl: enrichResp.data.audio_url ?? null,
                loadingEnrich: false,
            }));
        } catch {
            setTranslation((prev) => ({ ...prev, loadingEnrich: false }));
        }
    };

    useEffect(() => {
        if (Platform.OS !== 'web') return;
        const handleWebMessage = (event: MessageEvent) => {
            // Only accept messages coming directly from our sandboxed reading iframe
            if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
                return;
            }
            if (typeof event.data !== 'string') return;
            try {
                const data = JSON.parse(event.data);
                if (data.type === 'WORD_CLICK' && typeof data.word === 'string') {
                    void handleTextPress(data.word);
                }
            } catch {
                // Ignore malformed payloads
            }
        };
        window.addEventListener('message', handleWebMessage);
        return () => window.removeEventListener('message', handleWebMessage);
    }, []);

    const handleGo = async (overrideMode?: boolean) => {
        let finalUrl = urlInput.trim();
        if (!finalUrl) return;
        if (!finalUrl.startsWith('http://') && !finalUrl.startsWith('https://')) {
            finalUrl = 'https://' + finalUrl;
        }
        const useReader = overrideMode !== undefined ? overrideMode : readerMode;
        setLoadingPage(true);
        setPageError(null);
        try {
            const resp = await apiClient.get('/reading/fetch', {
                params: { url: finalUrl, mode: useReader ? 'reader' : 'original' },
                responseType: 'text',
            });
            setFetchedHtml(resp.data);
        } catch (err: any) {
            const msg = err?.response?.data?.detail || 'Web sayfası yüklenemedi. URL adresini kontrol edin.';
            setPageError(typeof msg === 'string' ? msg : 'Web sayfası yüklenemedi.');
            setFetchedHtml(null);
        } finally {
            setLoadingPage(false);
        }
    };

    const handleWebViewMessage = (event: any) => {
        try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.type === 'WORD_CLICK' && typeof data.word === 'string') {
                void handleTextPress(data.word);
            }
        } catch {
            // Ignore malformed messages
        }
    };

    const openDeckPicker = async () => {
        if (!user) {
            setLoginModalVisible(true);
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
                context: selectedContextSentence || translation.example || translation.m || undefined,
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

    const renderClickableText = (content: string) => {
        const paragraphs = content.split(/\n+/).filter((p) => p.trim().length > 0);
        return paragraphs.map((paragraph, pIdx) => {
            const tokens = paragraph.split(/(\s+)/);
            return (
                <View key={pIdx} style={styles.pasteParagraph}>
                    {tokens.map((tok, tIdx) => {
                        if (/^\s+$/.test(tok)) {
                            return <Text key={tIdx}> </Text>;
                        }
                        return (
                            <TouchableOpacity
                                key={tIdx}
                                onPress={() => void handleTextPress(tok, paragraph.slice(0, 280))}
                                activeOpacity={0.6}
                            >
                                <Text style={styles.pasteWord}>{tok}</Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
            );
        });
    };

    return (
        <View style={styles.container}>
            {/* Mode Tabs */}
            <View style={styles.tabBar}>
                <TouchableOpacity
                    style={[styles.tabBtn, activeTab === 'url' && styles.tabBtnActive]}
                    onPress={() => setActiveTab('url')}
                >
                    <Globe size={15} color={activeTab === 'url' ? colors.bg : colors.textSecondary} />
                    <Text style={[styles.tabBtnText, activeTab === 'url' && styles.tabBtnTextActive]}>
                        Web Sayfası
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[styles.tabBtn, activeTab === 'paste' && styles.tabBtnActive]}
                    onPress={() => setActiveTab('paste')}
                >
                    <FileText size={15} color={activeTab === 'paste' ? colors.bg : colors.textSecondary} />
                    <Text style={[styles.tabBtnText, activeTab === 'paste' && styles.tabBtnTextActive]}>
                        Metin Yapıştır
                    </Text>
                </TouchableOpacity>

                {activeTab === 'url' && (
                    <TouchableOpacity
                        style={[styles.readerChip, readerMode && styles.readerChipActive]}
                        onPress={() => {
                            const next = !readerMode;
                            setReaderMode(next);
                            if (urlInput.trim() && fetchedHtml) {
                                void handleGo(next);
                            }
                        }}
                    >
                        <Sparkles size={13} color={readerMode ? colors.primary : colors.textMuted} />
                        <Text style={[styles.readerChipText, readerMode && { color: colors.primary }]}>
                            {readerMode ? 'Sade Görünüm' : 'Orijinal Site'}
                        </Text>
                    </TouchableOpacity>
                )}
            </View>

            {activeTab === 'url' ? (
                <>
                    <View style={styles.topBar}>
                        <TextInput
                            style={styles.urlInput}
                            placeholder="Web adresi girin (örn. en.wikipedia.org/wiki/Language)..."
                            placeholderTextColor={colors.textMuted}
                            value={urlInput}
                            onChangeText={setUrlInput}
                            autoCapitalize="none"
                            autoCorrect={false}
                            keyboardType="url"
                            onSubmitEditing={() => void handleGo()}
                        />
                        <TouchableOpacity style={styles.goBtn} onPress={() => void handleGo()} disabled={loadingPage}>
                            {loadingPage ? (
                                <ActivityIndicator size="small" color={colors.bg} />
                            ) : (
                                <Text style={styles.goBtnText}>Git</Text>
                            )}
                        </TouchableOpacity>
                    </View>

                    <View
                        style={[
                            styles.webContainer,
                            isMobile && styles.webContainerMobile,
                            { backgroundColor: fetchedHtml && !readerMode ? '#FFFFFF' : colors.surface },
                        ]}
                    >
                        {loadingPage ? (
                            <View style={styles.placeholder}>
                                <ActivityIndicator size="large" color={colors.primary} />
                                <Text style={[styles.placeholderText, { marginTop: 14 }]}>Sayfa güvenli şekilde hazırlanıyor...</Text>
                            </View>
                        ) : pageError ? (
                            <View style={styles.placeholder}>
                                <Text style={[styles.placeholderText, { color: colors.danger }]}>{pageError}</Text>
                                <Text style={[styles.placeholderSub, { marginTop: 8 }]}>
                                    Bazı siteler proxy erişimini engelleyebilir; "Metin Yapıştır" sekmesini kullanabilirsiniz.
                                </Text>
                            </View>
                        ) : fetchedHtml ? (
                            Platform.OS === 'web' ? (
                                <iframe
                                    ref={iframeRef}
                                    srcDoc={fetchedHtml}
                                    sandbox="allow-scripts"
                                    style={{ flex: 1, width: '100%', height: '100%', border: 'none', borderRadius: 16 }}
                                    title="LinguScan Reading Mode"
                                />
                            ) : (
                                <WebView
                                    source={{ html: fetchedHtml }}
                                    originWhitelist={['*']}
                                    style={{ flex: 1, borderRadius: 16 }}
                                    onMessage={handleWebViewMessage}
                                    javaScriptEnabled={true}
                                    domStorageEnabled={false}
                                />
                            )
                        ) : (
                            <View style={styles.placeholder}>
                                <BookOpen size={48} color={colors.tertiary} style={{ marginBottom: 16 }} />
                                <Text style={styles.placeholderText}>Web sayfalarında kelimelere tıklayarak okuyun!</Text>
                                <Text style={styles.placeholderSub}>Örn: en.wikipedia.org, bbc.com, medium.com</Text>
                            </View>
                        )}
                    </View>
                </>
            ) : (
                <ScrollView
                    style={styles.pasteScroll}
                    contentContainerStyle={[styles.pasteContent, isMobile && { padding: spacing.md }]}
                >
                    {!activePasteText ? (
                        <View style={styles.pasteInputCard}>
                            <Text style={styles.pasteHeading}>İngilizce Metin Yapıştır</Text>
                            <Text style={styles.pasteHint}>
                                Herhangi bir makale, kitap paragrafı veya ders notu yapıştır; kelimelere tıklayıp anında çevir ve sesli dinle.
                            </Text>
                            <TextInput
                                style={styles.pasteTextarea}
                                multiline
                                placeholder="İngilizce metninizi buraya yapıştırın..."
                                placeholderTextColor={colors.textMuted}
                                value={pasteDraft}
                                onChangeText={setPasteDraft}
                                textAlignVertical="top"
                            />
                            <View style={styles.pasteActions}>
                                <TouchableOpacity
                                    style={styles.sampleBtn}
                                    onPress={() => {
                                        setPasteDraft(SAMPLE_ARTICLE);
                                        setActivePasteText(SAMPLE_ARTICLE);
                                    }}
                                >
                                    <Sparkles size={15} color={colors.primary} />
                                    <Text style={styles.sampleBtnText}>Örnek Metinle Dene</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.startReadBtn}
                                    onPress={() => {
                                        if (!pasteDraft.trim()) {
                                            showAlert('Bilgi', 'Lütfen önce bir metin yapıştırın.');
                                            return;
                                        }
                                        setActivePasteText(pasteDraft.trim());
                                    }}
                                >
                                    <Text style={styles.startReadBtnText}>Okumaya Başla</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    ) : (
                        <View style={styles.pasteReaderCard}>
                            <View style={styles.pasteReaderHeader}>
                                <Text style={styles.pasteReaderBadge}>Kelimelere dokunarak çevir</Text>
                                <TouchableOpacity
                                    style={styles.editTextBtn}
                                    onPress={() => setActivePasteText('')}
                                >
                                    <Text style={styles.editTextBtnTxt}>Metni Değiştir</Text>
                                </TouchableOpacity>
                            </View>
                            {renderClickableText(activePasteText)}
                        </View>
                    )}
                </ScrollView>
            )}

            {/* Toast */}
            {toast && (
                <View style={[styles.toast, toast.success ? styles.toastSuccess : styles.toastError]}>
                    {toast.success ? <Check size={16} color={colors.bg} /> : <X size={16} color="#fff" />}
                    <Text style={[styles.toastText, { color: toast.success ? colors.bg : '#fff' }]}>
                        {toast.message}
                    </Text>
                </View>
            )}

            {/* Translation Modal */}
            <Modal
                visible={translationVisible}
                transparent
                animationType="slide"
                onRequestClose={() => setTranslationVisible(false)}
            >
                <Pressable style={styles.modalOverlay} onPress={() => setTranslationVisible(false)}>
                    <Pressable style={styles.modalContent} onPress={(e) => e.stopPropagation()}>
                        {!!translation.provider && !translation.loadingTranslation && (
                            <Text style={styles.providerBadge}>{translation.provider}</Text>
                        )}

                        <View style={styles.wordHeaderRow}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.originalText}>{selectedText}</Text>
                                {!!translation.phonetic && (
                                    <Text style={styles.phoneticText}>{translation.phonetic}</Text>
                                )}
                            </View>
                            <TouchableOpacity
                                style={styles.speakCircle}
                                onPress={() => void speakText(selectedText, 'en', translation.audioUrl)}
                                accessibilityLabel="Telaffuzu dinle"
                            >
                                <Volume2 size={20} color={colors.primary} />
                            </TouchableOpacity>
                        </View>

                        {translation.loadingTranslation ? (
                            <View style={{ alignItems: 'center', marginVertical: 24 }}>
                                <ActivityIndicator color={colors.primary} />
                                <Text style={{ color: colors.textMuted, marginTop: 8, fontSize: 13 }}>
                                    Çeviri yapılıyor...
                                </Text>
                            </View>
                        ) : (
                            <View style={styles.translationBox}>
                                <Text style={styles.translationText}>{translation.t}</Text>

                                {translation.loadingEnrich ? (
                                    <View style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                        <ActivityIndicator size="small" color={colors.textMuted} />
                                        <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                                            Anlam ve örnek cümle yükleniyor...
                                        </Text>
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
                                onPress={() => void openDeckPicker()}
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
                    </Pressable>
                </Pressable>
            </Modal>

            {/* Deck Picker Modal */}
            <Modal
                visible={deckPickerVisible}
                transparent
                animationType="slide"
                onRequestClose={() => setDeckPickerVisible(false)}
            >
                <Pressable style={styles.modalOverlay} onPress={() => setDeckPickerVisible(false)}>
                    <Pressable style={styles.modalContent} onPress={(e) => e.stopPropagation()}>
                        <Text style={styles.modalTitle}>Hangi desteye ekleyelim?</Text>

                        {fetchingDecks ? (
                            <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />
                        ) : decks.length === 0 ? (
                            <View style={styles.noDeckContainer}>
                                <Text style={styles.noDeckText}>
                                    Henüz desten yok.{'\n'}Önce "Destelerim" ekranından bir deste oluştur.
                                </Text>
                            </View>
                        ) : (
                            <ScrollView style={styles.deckList} showsVerticalScrollIndicator={false}>
                                {decks.map((deck, idx) => (
                                    <TouchableOpacity
                                        key={deck.id}
                                        style={styles.deckOption}
                                        onPress={() => void addToSelectedDeck(deck)}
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
                    </Pressable>
                </Pressable>
            </Modal>

            <LoginModal visible={loginModalVisible} onClose={() => setLoginModalVisible(false)} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    tabBar: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
        paddingHorizontal: 12,
        paddingTop: 10,
        paddingBottom: 8,
        backgroundColor: colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    tabBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 7,
        paddingHorizontal: 14,
        borderRadius: radius.full,
        backgroundColor: colors.surfaceHigh,
    },
    tabBtnActive: { backgroundColor: colors.primary },
    tabBtnText: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
    tabBtnTextActive: { color: colors.bg, fontWeight: '700' },
    readerChip: {
        marginLeft: 'auto',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: radius.full,
        borderWidth: 1,
        borderColor: colors.border,
    },
    readerChipActive: { borderColor: colors.primary, backgroundColor: colors.primaryDim },
    readerChipText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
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
        paddingHorizontal: 18,
        borderRadius: radius.md,
        justifyContent: 'center',
        alignItems: 'center',
    },
    goBtnText: { color: colors.bg, fontWeight: '700', fontSize: 14 },
    webContainer: {
        flex: 1,
        marginHorizontal: '7.5%',
        marginVertical: 20,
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
    webContainerMobile: {
        marginHorizontal: 8,
        marginVertical: 8,
        borderRadius: radius.lg,
    },
    placeholder: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
    },
    placeholderText: {
        color: colors.textSecondary,
        fontSize: 16,
        fontWeight: '600',
        textAlign: 'center',
    },
    placeholderSub: {
        color: colors.textMuted,
        fontSize: 13,
        textAlign: 'center',
        marginTop: 8,
    },
    pasteScroll: { flex: 1 },
    pasteContent: {
        padding: spacing.lg,
        maxWidth: 820,
        width: '100%',
        alignSelf: 'center',
    },
    pasteInputCard: {
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        padding: spacing.lg,
        borderWidth: 1,
        borderColor: colors.border,
    },
    pasteHeading: { fontSize: 20, fontWeight: '800', color: colors.textPrimary, marginBottom: 6 },
    pasteHint: { fontSize: 14, color: colors.textMuted, lineHeight: 20, marginBottom: 14 },
    pasteTextarea: {
        minHeight: 200,
        backgroundColor: colors.bg,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 14,
        color: colors.textPrimary,
        fontSize: 15,
        lineHeight: 24,
        marginBottom: 14,
    },
    pasteActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'flex-end' },
    sampleBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 11,
        paddingHorizontal: 16,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.primary,
        backgroundColor: colors.primaryDim,
    },
    sampleBtnText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
    startReadBtn: {
        paddingVertical: 11,
        paddingHorizontal: 20,
        borderRadius: radius.md,
        backgroundColor: colors.primary,
    },
    startReadBtnText: { color: colors.bg, fontWeight: '700', fontSize: 14 },
    pasteReaderCard: {
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        padding: spacing.lg,
        borderWidth: 1,
        borderColor: colors.border,
    },
    pasteReaderHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 18,
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    pasteReaderBadge: { fontSize: 12, fontWeight: '700', color: colors.primary, textTransform: 'uppercase' },
    editTextBtn: {
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceHigh,
    },
    editTextBtnTxt: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
    pasteParagraph: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginBottom: 16,
        rowGap: 6,
    },
    pasteWord: {
        fontSize: 18,
        lineHeight: 28,
        color: colors.textPrimary,
        paddingHorizontal: 2,
        borderRadius: 4,
    },

    // Modal Styles
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'flex-end' },
    modalContent: {
        backgroundColor: colors.surface,
        borderTopLeftRadius: radius.xl,
        borderTopRightRadius: radius.xl,
        padding: 24,
        position: 'relative',
    },
    providerBadge: {
        position: 'absolute',
        top: 12,
        right: 16,
        fontSize: 10,
        color: colors.textMuted,
        fontWeight: '600',
        letterSpacing: 0.8,
        textTransform: 'uppercase',
    },
    wordHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 14,
        marginTop: 6,
    },
    originalText: { fontSize: 22, fontWeight: '800', color: colors.textPrimary },
    phoneticText: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
    speakCircle: {
        width: 42,
        height: 42,
        borderRadius: 21,
        backgroundColor: colors.primaryDim,
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginBottom: 16 },
    translationBox: { backgroundColor: colors.surfaceHigh, padding: 16, borderRadius: radius.md, marginBottom: 20 },
    translationText: { fontSize: 20, color: colors.primary, fontWeight: '700' },
    meaningText: { fontSize: 13, color: colors.textSecondary, marginTop: 10, fontStyle: 'italic' },
    exampleContainer: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
    exampleLabel: { fontSize: 11, color: colors.textMuted, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.8 },
    modalButtons: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    btn: { flex: 1, paddingVertical: 14, borderRadius: radius.md, alignItems: 'center' },
    addBtn: { backgroundColor: colors.primary },
    closeBtn: { backgroundColor: colors.surfaceHigh },
    btnText: { color: colors.bg, fontWeight: '700', fontSize: 15 },
    closeBtnText: { color: colors.textPrimary, fontWeight: '700', fontSize: 15 },
    noDeckContainer: { alignItems: 'center', paddingVertical: 16 },
    noDeckText: { color: colors.textSecondary, textAlign: 'center', fontSize: 15, lineHeight: 24 },
    deckList: { maxHeight: 300, marginBottom: 12 },
    deckOption: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    deckDot: { width: 12, height: 12, borderRadius: 6, marginRight: 14 },
    deckOptionText: { flex: 1, fontSize: 16, color: colors.textPrimary, fontWeight: '600' },
    toast: {
        position: 'absolute',
        bottom: 28,
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 20,
        paddingVertical: 12,
        borderRadius: 24,
    },
    toastSuccess: { backgroundColor: colors.primary },
    toastError: { backgroundColor: colors.danger },
    toastText: { fontWeight: '700', fontSize: 14 },
});
