import React, { useCallback, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Modal,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { RouteProp, useFocusEffect, useRoute } from '@react-navigation/native';
import { Edit3, Inbox, Plus, Volume2, X } from 'lucide-react-native';

import { apiClient } from '../api/client';
import { colors, radius, spacing, typography } from '../theme';
import { RootStackParamList } from '../types/navigation';
import { confirmAction, showAlert } from '../utils/alert';
import { speakText } from '../utils/speech';

type RoutePropType = RouteProp<RootStackParamList, 'SentenceDeckDetail'>;

interface SentenceCard {
    id: number;
    front: string;
    back: string;
}

export default function SentenceDeckDetailScreen() {
    const route = useRoute<RoutePropType>();
    const { deckId, deckName } = route.params;

    const [cards, setCards] = useState<SentenceCard[]>([]);
    const [loading, setLoading] = useState(true);

    const [modalVisible, setModalVisible] = useState(false);
    const [editingCard, setEditingCard] = useState<SentenceCard | null>(null);
    const [frontInput, setFrontInput] = useState('');
    const [backInput, setBackInput] = useState('');
    const [saving, setSaving] = useState(false);

    const fetchCards = async () => {
        setLoading(true);
        try {
            const resp = await apiClient.get(`/sentences/decks/${deckId}`);
            setCards(resp.data.cards ?? []);
        } catch {
            showAlert('Hata', 'Cümleler yüklenemedi.');
        } finally {
            setLoading(false);
        }
    };

    useFocusEffect(
        useCallback(() => {
            void fetchCards();
        }, [deckId])
    );

    const openAdd = () => {
        setEditingCard(null);
        setFrontInput('');
        setBackInput('');
        setModalVisible(true);
    };

    const openEdit = (card: SentenceCard) => {
        setEditingCard(card);
        setFrontInput(card.front);
        setBackInput(card.back);
        setModalVisible(true);
    };

    const handleSave = async () => {
        if (!frontInput.trim() || !backInput.trim()) {
            showAlert('Eksik Bilgi', 'Cümle ve çeviri alanları boş bırakılamaz.');
            return;
        }
        setSaving(true);
        try {
            if (editingCard) {
                const resp = await apiClient.put(`/sentences/cards/${editingCard.id}`, {
                    front: frontInput.trim(),
                    back: backInput.trim(),
                });
                setCards((prev) => prev.map((c) => (c.id === editingCard.id ? resp.data : c)));
            } else {
                const resp = await apiClient.post(`/sentences/decks/${deckId}/cards`, {
                    front: frontInput.trim(),
                    back: backInput.trim(),
                });
                setCards((prev) => [...prev, resp.data]);
            }
            setModalVisible(false);
        } catch {
            showAlert('Hata', 'Cümle kaydedilemedi.');
        } finally {
            setSaving(false);
        }
    };

    const deleteCard = (card: SentenceCard) =>
        confirmAction(
            'Cümleyi Kaldır',
            'Bu cümle desteden kaldırılsın mı?',
            async () => {
                try {
                    await apiClient.delete(`/sentences/cards/${card.id}`);
                    setCards((prev) => prev.filter((c) => c.id !== card.id));
                } catch {
                    showAlert('Hata', 'Cümle kaldırılamadı.');
                }
            },
            'Kaldır'
        );

    return (
        <View style={s.container}>
            <View style={s.header}>
                <View style={{ flex: 1 }}>
                    <Text style={s.title} numberOfLines={1}>
                        {deckName}
                    </Text>
                    <Text style={s.count}>{cards.length} cümle</Text>
                </View>
                <TouchableOpacity style={s.addBtn} onPress={openAdd}>
                    <Plus size={16} color={colors.bg} />
                    <Text style={s.addBtnTxt}>Cümle Ekle</Text>
                </TouchableOpacity>
            </View>

            {loading ? (
                <View style={s.center}>
                    <ActivityIndicator size="large" color={colors.primary} />
                </View>
            ) : cards.length === 0 ? (
                <View style={s.empty}>
                    <Inbox size={56} color={colors.textMuted} style={{ marginBottom: 16 }} />
                    <Text style={s.emptyTitle}>Bu destede cümle yok</Text>
                    <Text style={s.emptySub}>Yukarıdaki butonla veya görsel ekranından cümle ekleyebilirsin.</Text>
                </View>
            ) : (
                <FlatList
                    data={cards}
                    keyExtractor={(i) => i.id.toString()}
                    renderItem={({ item }) => (
                        <View style={cs.card}>
                            <View style={cs.content}>
                                <Text style={cs.front}>{item.front}</Text>
                                <Text style={cs.back}>{item.back}</Text>
                            </View>
                            <View style={cs.actions}>
                                <TouchableOpacity style={cs.actionBtn} onPress={() => void speakText(item.front, 'en')}>
                                    <Volume2 size={18} color={colors.primary} />
                                </TouchableOpacity>
                                <TouchableOpacity style={cs.actionBtn} onPress={() => openEdit(item)}>
                                    <Edit3 size={17} color={colors.textSecondary} />
                                </TouchableOpacity>
                                <TouchableOpacity style={cs.actionBtn} onPress={() => deleteCard(item)}>
                                    <X size={20} color={colors.danger} />
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}
                    contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
                    showsVerticalScrollIndicator={false}
                />
            )}

            <Modal
                visible={modalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setModalVisible(false)}
            >
                <Pressable style={s.overlay} onPress={() => setModalVisible(false)}>
                    <Pressable style={s.modal} onPress={(e) => e.stopPropagation()}>
                        <Text style={s.modalTitle}>{editingCard ? 'Cümleyi Düzenle' : 'Yeni Cümle Ekle'}</Text>
                        <TextInput
                            style={[s.input, { minHeight: 72 }]}
                            placeholder="Orijinal cümle"
                            placeholderTextColor={colors.textMuted}
                            value={frontInput}
                            onChangeText={setFrontInput}
                            multiline
                        />
                        <TextInput
                            style={[s.input, { minHeight: 72 }]}
                            placeholder="Türkçe çevirisi"
                            placeholderTextColor={colors.textMuted}
                            value={backInput}
                            onChangeText={setBackInput}
                            multiline
                        />
                        <View style={s.btnRow}>
                            <TouchableOpacity style={s.cancelBtn} onPress={() => setModalVisible(false)}>
                                <Text style={s.cancelTxt}>İptal</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={s.confirmBtn} onPress={() => void handleSave()} disabled={saving}>
                                {saving ? (
                                    <ActivityIndicator size="small" color={colors.bg} />
                                ) : (
                                    <Text style={s.confirmTxt}>Kaydet</Text>
                                )}
                            </TouchableOpacity>
                        </View>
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
    content: { flex: 1, padding: 16 },
    front: { ...typography.bodyBold, marginBottom: 8, fontSize: 16, lineHeight: 23 },
    back: { fontSize: 15, color: colors.primary, fontWeight: '600', lineHeight: 21 },
    actions: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
    actionBtn: { padding: 10 },
});

const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: colors.surface,
        padding: spacing.lg,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    title: { ...typography.h2, marginBottom: 4 },
    count: { ...typography.caption, color: colors.textMuted },
    addBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: colors.primary,
        paddingVertical: 9,
        paddingHorizontal: 15,
        borderRadius: radius.full,
    },
    addBtnTxt: { color: colors.bg, fontWeight: '700', fontSize: 13 },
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
});
