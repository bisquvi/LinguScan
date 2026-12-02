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
    useWindowDimensions,
    View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Edit3, PenTool, Plus, X } from 'lucide-react-native';

import { apiClient } from '../api/client';
import { colors, radius, spacing, typography } from '../theme';
import { RootStackParamList } from '../types/navigation';
import { confirmAction, showAlert } from '../utils/alert';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'SentenceDecks'>;

interface SentenceDeck {
    id: number;
    name: string;
    cards: any[];
}

const COVER_COLORS = colors.covers;

export default function SentenceDecksScreen() {
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const [decks, setDecks] = useState<SentenceDeck[]>([]);
    const [loading, setLoading] = useState(true);
    const [createVisible, setCreateVisible] = useState(false);
    const [newDeckName, setNewDeckName] = useState('');
    const [creating, setCreating] = useState(false);

    const [editingDeck, setEditingDeck] = useState<SentenceDeck | null>(null);
    const [editName, setEditName] = useState('');
    const [renaming, setRenaming] = useState(false);

    const navigation = useNavigation<NavigationProp>();

    const fetchDecks = async () => {
        setLoading(true);
        try {
            const resp = await apiClient.get('/sentences/decks/');
            setDecks(resp.data);
        } catch {
            showAlert('Hata', 'Cümle desteleri yüklenemedi.');
        } finally {
            setLoading(false);
        }
    };

    useFocusEffect(
        useCallback(() => {
            void fetchDecks();
        }, [])
    );

    const createDeck = async () => {
        if (!newDeckName.trim()) return;
        setCreating(true);
        try {
            await apiClient.post('/sentences/decks/', { name: newDeckName.trim() });
            setNewDeckName('');
            setCreateVisible(false);
            await fetchDecks();
        } catch {
            showAlert('Hata', 'Cümle destesi oluşturulamadı.');
        } finally {
            setCreating(false);
        }
    };

    const handleRename = async () => {
        if (!editingDeck || !editName.trim()) return;
        setRenaming(true);
        try {
            await apiClient.put(`/sentences/decks/${editingDeck.id}`, { name: editName.trim() });
            setDecks((prev) =>
                prev.map((d) => (d.id === editingDeck.id ? { ...d, name: editName.trim() } : d))
            );
            setEditingDeck(null);
        } catch {
            showAlert('Hata', 'Deste adı güncellenemedi.');
        } finally {
            setRenaming(false);
        }
    };

    const deleteDeck = (deck: SentenceDeck) =>
        confirmAction(
            'Desteyi Sil',
            `"${deck.name}" silinsin mi?`,
            async () => {
                try {
                    await apiClient.delete(`/sentences/decks/${deck.id}`);
                    setDecks((prev) => prev.filter((d) => d.id !== deck.id));
                } catch (err: any) {
                    showAlert('Hata', `Silinemedi: ${err?.message ?? '?'}`);
                }
            },
            'Sil'
        );

    const renderItem = ({ item, index }: { item: SentenceDeck; index: number }) => {
        const color = COVER_COLORS[index % COVER_COLORS.length];
        return (
            <View style={s.card}>
                <TouchableOpacity
                    style={s.cardInner}
                    onPress={() => navigation.navigate('SentenceDeckDetail', { deckId: item.id, deckName: item.name })}
                    activeOpacity={0.8}
                >
                    <View style={[s.cover, { backgroundColor: color }]}>
                        <Text style={s.initial}>{item.name.charAt(0).toUpperCase()}</Text>
                    </View>
                    <View style={s.info}>
                        <Text style={s.deckName} numberOfLines={1}>
                            {item.name}
                        </Text>
                        <Text style={s.cardCount}>{item.cards?.length || 0} cümle</Text>
                    </View>
                </TouchableOpacity>
                <TouchableOpacity
                    style={s.actionBtn}
                    onPress={() => {
                        setEditingDeck(item);
                        setEditName(item.name);
                    }}
                >
                    <Edit3 size={17} color={colors.textSecondary} />
                </TouchableOpacity>
                <TouchableOpacity style={s.actionBtn} onPress={() => deleteDeck(item)}>
                    <X size={20} color={colors.danger} />
                </TouchableOpacity>
            </View>
        );
    };

    return (
        <View style={s.container}>
            <View style={[s.header, { padding: isMobile ? spacing.md : spacing.lg }]}>
                <View>
                    <Text style={[s.headerTitle, { fontSize: isMobile ? 22 : 28 }]}>Cümlelerim</Text>
                    <Text style={s.headerSub}>{decks.length} deste</Text>
                </View>
                <TouchableOpacity style={s.newBtn} onPress={() => setCreateVisible(true)}>
                    <Plus size={16} color={colors.bg} />
                    <Text style={s.newBtnTxt}>Yeni Deste</Text>
                </TouchableOpacity>
            </View>

            {loading ? (
                <View style={s.center}>
                    <ActivityIndicator size="large" color={colors.primary} />
                </View>
            ) : decks.length === 0 ? (
                <View style={s.empty}>
                    <PenTool size={64} color={colors.textMuted} style={{ marginBottom: 16 }} />
                    <Text style={s.emptyTitle}>Henüz cümle destesi yok</Text>
                    <Text style={s.emptyText}>İlk cümle desteni oluştur!</Text>
                    <TouchableOpacity style={s.emptyBtn} onPress={() => setCreateVisible(true)}>
                        <Plus size={18} color={colors.bg} />
                        <Text style={s.emptyBtnTxt}>İlk Destemi Oluştur</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <FlatList
                    data={decks}
                    keyExtractor={(i) => i.id.toString()}
                    renderItem={renderItem}
                    contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
                    showsVerticalScrollIndicator={false}
                />
            )}

            <Modal
                visible={createVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setCreateVisible(false)}
            >
                <Pressable style={s.overlay} onPress={() => setCreateVisible(false)}>
                    <Pressable style={s.modal} onPress={(e) => e.stopPropagation()}>
                        <Text style={s.modalTitle}>Yeni Cümle Destesi</Text>
                        <TextInput
                            style={s.input}
                            placeholder="Deste adı (örn. Roman Sözleri)"
                            placeholderTextColor={colors.textMuted}
                            value={newDeckName}
                            onChangeText={setNewDeckName}
                            autoFocus
                            onSubmitEditing={() => void createDeck()}
                        />
                        <View style={s.btnRow}>
                            <TouchableOpacity
                                style={s.cancelBtn}
                                onPress={() => {
                                    setCreateVisible(false);
                                    setNewDeckName('');
                                }}
                            >
                                <Text style={s.cancelTxt}>İptal</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[s.confirmBtn, !newDeckName.trim() && s.disabled]}
                                onPress={() => void createDeck()}
                                disabled={!newDeckName.trim() || creating}
                            >
                                {creating ? (
                                    <ActivityIndicator color={colors.bg} size="small" />
                                ) : (
                                    <Text style={s.confirmTxt}>Oluştur</Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>

            <Modal
                visible={!!editingDeck}
                transparent
                animationType="fade"
                onRequestClose={() => setEditingDeck(null)}
            >
                <Pressable style={s.overlay} onPress={() => setEditingDeck(null)}>
                    <Pressable style={s.modal} onPress={(e) => e.stopPropagation()}>
                        <Text style={s.modalTitle}>Desteyi Yeniden Adlandır</Text>
                        <TextInput
                            style={s.input}
                            placeholder="Yeni deste adı"
                            placeholderTextColor={colors.textMuted}
                            value={editName}
                            onChangeText={setEditName}
                            autoFocus
                            onSubmitEditing={() => void handleRename()}
                        />
                        <View style={s.btnRow}>
                            <TouchableOpacity style={s.cancelBtn} onPress={() => setEditingDeck(null)}>
                                <Text style={s.cancelTxt}>İptal</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[s.confirmBtn, !editName.trim() && s.disabled]}
                                onPress={() => void handleRename()}
                                disabled={!editName.trim() || renaming}
                            >
                                {renaming ? (
                                    <ActivityIndicator color={colors.bg} size="small" />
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

const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingTop: spacing.lg,
    },
    headerTitle: { ...typography.h1 },
    headerSub: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
    newBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: colors.primary,
        paddingVertical: 9,
        paddingHorizontal: 16,
        borderRadius: radius.full,
    },
    newBtnTxt: { color: colors.bg, fontWeight: '700', fontSize: 13 },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: colors.border,
    },
    cardInner: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: 14 },
    cover: {
        width: 50,
        height: 50,
        borderRadius: radius.md,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 14,
    },
    initial: { fontSize: 22, fontWeight: '800', color: colors.bg },
    info: { flex: 1 },
    deckName: { ...typography.bodyBold, marginBottom: 3 },
    cardCount: { ...typography.caption },
    actionBtn: { paddingVertical: 16, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
    empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
    emptyTitle: { ...typography.h2, marginBottom: 8 },
    emptyText: { ...typography.body, color: colors.textMuted, textAlign: 'center', marginBottom: 24 },
    emptyBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: colors.primary,
        paddingVertical: 14,
        paddingHorizontal: 28,
        borderRadius: radius.full,
    },
    emptyBtnTxt: { color: colors.bg, fontWeight: '700', fontSize: 15 },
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
    modalTitle: { ...typography.h2, marginBottom: 18 },
    input: {
        backgroundColor: colors.surfaceHigh,
        borderRadius: radius.md,
        padding: 14,
        fontSize: 15,
        color: colors.textPrimary,
        marginBottom: 18,
        borderWidth: 1,
        borderColor: colors.border,
    },
    btnRow: { flexDirection: 'row', gap: 12 },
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
    disabled: { opacity: 0.45 },
    confirmTxt: { color: colors.bg, fontWeight: '700', fontSize: 15 },
});
