import React, { useCallback, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Modal,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Download, Edit3, Inbox, Play, Plus, Share2, Volume2, X } from 'lucide-react-native';

import { apiClient } from '../api/client';
import { colors, radius, spacing, typography } from '../theme';
import { RootStackParamList } from '../types/navigation';
import { confirmAction, showAlert } from '../utils/alert';
import { speakText } from '../utils/speech';

type NavProp = NativeStackNavigationProp<RootStackParamList, 'DeckDetail'>;
type RoutePropType = RouteProp<RootStackParamList, 'DeckDetail'>;

interface Card {
    id: number;
    front: string;
    back: string;
    context?: string;
}

export default function DeckDetailScreen() {
    const navigation = useNavigation<NavProp>();
    const route = useRoute<RoutePropType>();
    const { deckId, deckName } = route.params;

    const [cards, setCards] = useState<Card[]>([]);
    const [loading, setLoading] = useState(true);
    const [dueCount, setDueCount] = useState(0);

    // Edit / Add card modal
    const [cardModalVisible, setCardModalVisible] = useState(false);
    const [editingCard, setEditingCard] = useState<Card | null>(null);
    const [frontInput, setFrontInput] = useState('');
    const [backInput, setBackInput] = useState('');
    const [contextInput, setContextInput] = useState('');
    const [savingCard, setSavingCard] = useState(false);

    // Export modal
    const [exportVisible, setExportVisible] = useState(false);
    const [exporting, setExporting] = useState(false);

    const fetchCards = async () => {
        setLoading(true);
        try {
            const resp = await apiClient.get(`/decks/${deckId}`);
            setCards(resp.data.cards ?? []);
            setDueCount(resp.data.due_count ?? 0);
        } catch {
            showAlert('Hata', 'Kelimeler yüklenemedi.');
        } finally {
            setLoading(false);
        }
    };

    useFocusEffect(
        useCallback(() => {
            void fetchCards();
        }, [deckId])
    );

    const openAddCard = () => {
        setEditingCard(null);
        setFrontInput('');
        setBackInput('');
        setContextInput('');
        setCardModalVisible(true);
    };

    const openEditCard = (card: Card) => {
        setEditingCard(card);
        setFrontInput(card.front);
        setBackInput(card.back);
        setContextInput(card.context || '');
        setCardModalVisible(true);
    };

    const handleSaveCard = async () => {
        if (!frontInput.trim() || !backInput.trim()) {
            showAlert('Eksik Bilgi', 'Kelime ve anlam alanları boş bırakılamaz.');
            return;
        }
        setSavingCard(true);
        try {
            if (editingCard) {
                const resp = await apiClient.put(`/cards/${editingCard.id}`, {
                    front: frontInput.trim(),
                    back: backInput.trim(),
                    context: contextInput.trim(),
                });
                setCards((prev) => prev.map((c) => (c.id === editingCard.id ? resp.data : c)));
            } else {
                const resp = await apiClient.post(`/decks/${deckId}/cards`, {
                    front: frontInput.trim(),
                    back: backInput.trim(),
                    context: contextInput.trim() || undefined,
                });
                setCards((prev) => [...prev, resp.data]);
                setDueCount((d) => d + 1);
            }
            setCardModalVisible(false);
        } catch {
            showAlert('Hata', 'Kart kaydedilemedi.');
        } finally {
            setSavingCard(false);
        }
    };

    const deleteCard = (card: Card) =>
        confirmAction(
            'Kelimeyi Kaldır',
            `"${card.front}" desteden kaldırılsın mı?`,
            async () => {
                try {
                    await apiClient.delete(`/cards/${card.id}`);
                    setCards((prev) => prev.filter((c) => c.id !== card.id));
                } catch {
                    showAlert('Hata', 'Kelime kaldırılamadı.');
                }
            },
            'Kaldır'
        );

    const handleShareDeck = async () => {
        try {
            const resp = await apiClient.post(`/decks/${deckId}/share`);
            const code = resp.data?.share_id;
            if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard && code) {
                await navigator.clipboard.writeText(code).catch(() => {});
                showAlert(
                    'Deste Paylaşım Kodu Kopyalandı',
                    `Paylaşım Kodu: ${code}\n\nBaşka kullanıcılar "Destelerim → Kodla Ekle" üzerinden bu kodu girerek desteni kendi hesaplarına kopyalayabilir.`
                );
            } else {
                showAlert('Paylaşım Kodu', `Bu kodu paylaşabilirsin:\n\n${code}`);
            }
        } catch {
            showAlert('Hata', 'Paylaşım kodu oluşturulamadı.');
        }
    };

    const handleExport = async (format: 'anki' | 'csv' | 'json') => {
        setExporting(true);
        try {
            const resp = await apiClient.get(`/decks/${deckId}/export`, {
                params: { format },
                responseType: 'text',
            });
            const ext = format === 'anki' ? 'tsv' : format;
            const safeName = deckName.replace(/[^a-zA-Z0-9_-]/g, '_') || `deck_${deckId}`;

            if (Platform.OS === 'web' && typeof window !== 'undefined') {
                const blob = new Blob([resp.data], { type: 'text/plain;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${safeName}.${ext}`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                setExportVisible(false);
            } else {
                setExportVisible(false);
                showAlert('Dışa Aktarım Hazır', `Deste ${format.toUpperCase()} formatında hazırlandı (${cards.length} kart).`);
            }
        } catch {
            showAlert('Hata', 'Dışa aktarma sırasında bir hata oluştu.');
        } finally {
            setExporting(false);
        }
    };

    return (
        <View style={s.container}>
            {/* Header */}
            <View style={s.header}>
                <View style={s.headerTop}>
                    <View style={{ flex: 1, marginRight: 10 }}>
                        <Text style={s.deckTitle} numberOfLines={1}>
                            {deckName}
                        </Text>
                        <Text style={s.deckCount}>
                            {cards.length} kelime {dueCount > 0 ? `• ${dueCount} tekrar bekliyor` : ''}
                        </Text>
                    </View>
                    <TouchableOpacity
                        style={s.quizBtn}
                        onPress={() => navigation.navigate('QuizMode', { deckId, deckName })}
                    >
                        <Play size={14} color={colors.bg} fill={colors.bg} />
                        <Text style={s.quizBtnTxt}>Quiz'e Başla</Text>
                    </TouchableOpacity>
                </View>

                {/* Utility Bar */}
                <View style={s.toolRow}>
                    <TouchableOpacity style={s.toolChip} onPress={openAddCard}>
                        <Plus size={14} color={colors.primary} />
                        <Text style={[s.toolChipTxt, { color: colors.primary }]}>Kart Ekle</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={s.toolChip} onPress={() => setExportVisible(true)}>
                        <Download size={14} color={colors.textSecondary} />
                        <Text style={s.toolChipTxt}>Dışa Aktar (Anki/CSV)</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={s.toolChip} onPress={() => void handleShareDeck()}>
                        <Share2 size={14} color={colors.textSecondary} />
                        <Text style={s.toolChipTxt}>Paylaş</Text>
                    </TouchableOpacity>
                </View>
            </View>

            {loading ? (
                <View style={s.center}>
                    <ActivityIndicator size="large" color={colors.primary} />
                </View>
            ) : cards.length === 0 ? (
                <View style={s.empty}>
                    <Inbox size={56} color={colors.textMuted} style={{ marginBottom: 16 }} />
                    <Text style={s.emptyTitle}>Bu destede kelime yok</Text>
                    <Text style={s.emptySub}>Yukarıdaki "Kart Ekle" butonuyla veya görsel tarayarak kelime ekleyebilirsin.</Text>
                </View>
            ) : (
                <FlatList
                    data={cards}
                    keyExtractor={(i) => i.id.toString()}
                    renderItem={({ item }) => (
                        <View style={cs.card}>
                            <View style={cs.cardContent}>
                                <Text style={cs.front}>{item.front}</Text>
                                <Text style={cs.back}>{item.back}</Text>
                                {!!item.context && <Text style={cs.context}>{item.context}</Text>}
                            </View>
                            <View style={cs.actions}>
                                <TouchableOpacity
                                    style={cs.actionBtn}
                                    onPress={() => void speakText(item.front, 'en')}
                                    accessibilityLabel="Sesli dinle"
                                >
                                    <Volume2 size={18} color={colors.primary} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={cs.actionBtn}
                                    onPress={() => openEditCard(item)}
                                    accessibilityLabel="Kartı düzenle"
                                >
                                    <Edit3 size={17} color={colors.textSecondary} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={cs.actionBtn}
                                    onPress={() => deleteCard(item)}
                                    accessibilityLabel="Kartı sil"
                                >
                                    <X size={20} color={colors.danger} />
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}
                    contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
                    showsVerticalScrollIndicator={false}
                />
            )}

            {/* Add / Edit Card Modal */}
            <Modal
                visible={cardModalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setCardModalVisible(false)}
            >
                <Pressable style={s.overlay} onPress={() => setCardModalVisible(false)}>
                    <Pressable style={s.modal} onPress={(e) => e.stopPropagation()}>
                        <Text style={s.modalTitle}>{editingCard ? 'Kartı Düzenle' : 'Yeni Kart Ekle'}</Text>
                        <TextInput
                            style={s.input}
                            placeholder="Kelime (İngilizce)"
                            placeholderTextColor={colors.textMuted}
                            value={frontInput}
                            onChangeText={setFrontInput}
                        />
                        <TextInput
                            style={s.input}
                            placeholder="Anlam / Çeviri"
                            placeholderTextColor={colors.textMuted}
                            value={backInput}
                            onChangeText={setBackInput}
                        />
                        <TextInput
                            style={[s.input, { minHeight: 72 }]}
                            placeholder="Örnek cümle veya bağlam (opsiyonel)"
                            placeholderTextColor={colors.textMuted}
                            value={contextInput}
                            onChangeText={setContextInput}
                            multiline
                        />
                        <View style={s.btnRow}>
                            <TouchableOpacity style={s.cancelBtn} onPress={() => setCardModalVisible(false)}>
                                <Text style={s.cancelTxt}>İptal</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={s.confirmBtn} onPress={() => void handleSaveCard()} disabled={savingCard}>
                                {savingCard ? (
                                    <ActivityIndicator size="small" color={colors.bg} />
                                ) : (
                                    <Text style={s.confirmTxt}>Kaydet</Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* Export Format Modal */}
            <Modal
                visible={exportVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setExportVisible(false)}
            >
                <Pressable style={s.overlay} onPress={() => setExportVisible(false)}>
                    <Pressable style={s.modal} onPress={(e) => e.stopPropagation()}>
                        <Text style={s.modalTitle}>Desteyi Dışa Aktar</Text>
                        <TouchableOpacity
                            style={s.exportOption}
                            onPress={() => void handleExport('anki')}
                            disabled={exporting}
                        >
                            <Text style={s.exportTitle}>Anki (.tsv)</Text>
                            <Text style={s.exportDesc}>Anki masaüstü/mobil uygulamasına doğrudan aktarılabilir.</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={s.exportOption}
                            onPress={() => void handleExport('csv')}
                            disabled={exporting}
                        >
                            <Text style={s.exportTitle}>Excel / CSV (.csv)</Text>
                            <Text style={s.exportDesc}>Excel ve Google Sheets ile uyumlu UTF-8 tablo.</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={s.exportOption}
                            onPress={() => void handleExport('json')}
                            disabled={exporting}
                        >
                            <Text style={s.exportTitle}>JSON (.json)</Text>
                            <Text style={s.exportDesc}>Yedekleme veya geliştirici entegrasyonu için.</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[s.cancelBtn, { marginTop: 10 }]}
                            onPress={() => setExportVisible(false)}
                        >
                            <Text style={s.cancelTxt}>Kapat</Text>
                        </TouchableOpacity>
                    </Pressable>
                </Pressable>
            </Modal>
        </View>
    );
}

const cs = StyleSheet.create({
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: colors.border,
    },
    cardContent: { flex: 1, padding: 16 },
    front: { ...typography.bodyBold, marginBottom: 4, fontSize: 17 },
    back: { fontSize: 15, color: colors.primary, marginBottom: 4, fontWeight: '600' },
    context: { ...typography.caption, fontStyle: 'italic' },
    actions: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
    actionBtn: { padding: 10 },
});

const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    header: {
        backgroundColor: colors.surface,
        padding: spacing.lg,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    deckTitle: { ...typography.h2, marginBottom: 4 },
    deckCount: { ...typography.caption, color: colors.textMuted },
    quizBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: colors.primary,
        paddingVertical: 10,
        paddingHorizontal: 18,
        borderRadius: radius.full,
    },
    quizBtnTxt: { color: colors.bg, fontWeight: '700', fontSize: 14 },
    toolRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
    toolChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: colors.surfaceHigh,
        borderWidth: 1,
        borderColor: colors.border,
        paddingVertical: 7,
        paddingHorizontal: 12,
        borderRadius: radius.full,
    },
    toolChipTxt: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
    empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
    emptyTitle: { ...typography.h3, marginBottom: 8 },
    emptySub: { ...typography.body, color: colors.textMuted, textAlign: 'center' },
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.75)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: spacing.lg,
    },
    modal: {
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        padding: spacing.xl,
        width: '100%',
        maxWidth: 460,
        borderWidth: 1,
        borderColor: colors.border,
    },
    modalTitle: { ...typography.h2, marginBottom: 16 },
    input: {
        backgroundColor: colors.surfaceHigh,
        borderRadius: radius.md,
        padding: 13,
        fontSize: 15,
        color: colors.textPrimary,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: colors.border,
    },
    btnRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
    cancelBtn: {
        flex: 1,
        paddingVertical: 13,
        borderRadius: radius.md,
        alignItems: 'center',
        backgroundColor: colors.surfaceHigh,
        borderWidth: 1,
        borderColor: colors.border,
    },
    cancelTxt: { ...typography.bodyBold, color: colors.textSecondary },
    confirmBtn: {
        flex: 1,
        paddingVertical: 13,
        borderRadius: radius.md,
        alignItems: 'center',
        backgroundColor: colors.primary,
    },
    confirmTxt: { color: colors.bg, fontWeight: '700', fontSize: 15 },
    exportOption: {
        backgroundColor: colors.surfaceHigh,
        borderRadius: radius.md,
        padding: 14,
        marginBottom: 10,
        borderWidth: 1,
        borderColor: colors.border,
    },
    exportTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: 3 },
    exportDesc: { fontSize: 12, color: colors.textMuted },
});
