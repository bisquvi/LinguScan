import React, { useCallback, useRef, useState } from 'react';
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
    useWindowDimensions,
    View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
    CheckCircle,
    Clock,
    Download,
    Edit3,
    FileSpreadsheet,
    Library,
    Plus,
    X,
} from 'lucide-react-native';

import { apiClient } from '../api/client';
import { colors, radius, spacing, typography } from '../theme';
import { RootStackParamList } from '../types/navigation';
import { confirmAction, showAlert } from '../utils/alert';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Decks'>;

interface Deck {
    id: number;
    name: string;
    share_id?: string | null;
    due_count?: number;
    cards: any[];
}

const COVER_COLORS = colors.covers;

const ModalBox = ({
    children,
    onClose,
}: {
    children: React.ReactNode;
    onClose: () => void;
}) => (
    <Pressable style={s.overlay} onPress={onClose}>
        <Pressable style={s.modal} onPress={(e) => e.stopPropagation()}>
            {children}
        </Pressable>
    </Pressable>
);

export default function DecksScreen() {
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const [decks, setDecks] = useState<Deck[]>([]);
    const [loading, setLoading] = useState(true);

    // Create deck + Excel import
    const [createVisible, setCreateVisible] = useState(false);
    const [newDeckName, setNewDeckName] = useState('');
    const [creating, setCreating] = useState(false);
    const [excelFile, setExcelFile] = useState<File | null>(null);
    const [importing, setImporting] = useState(false);
    const [importResult, setImportResult] = useState<{ imported: number } | null>(null);
    const excelInputRef = useRef<HTMLInputElement | null>(null);

    // Rename deck
    const [editingDeck, setEditingDeck] = useState<Deck | null>(null);
    const [editDeckName, setEditDeckName] = useState('');
    const [renaming, setRenaming] = useState(false);

    // Clone shared deck
    const [cloneVisible, setCloneVisible] = useState(false);
    const [shareCode, setShareCode] = useState('');
    const [cloning, setCloning] = useState(false);

    // Manual card add
    const [manualVisible, setManualVisible] = useState(false);
    const [manualFront, setManualFront] = useState('');
    const [manualBack, setManualBack] = useState('');
    const [manualContext, setManualContext] = useState('');
    const [deckPickerVisible, setDeckPickerVisible] = useState(false);
    const [fetchingDecks, setFetchingDecks] = useState(false);
    const [addingCard, setAddingCard] = useState(false);

    const navigation = useNavigation<NavigationProp>();

    const fetchDecks = async () => {
        setLoading(true);
        try {
            const resp = await apiClient.get('/decks/');
            setDecks(resp.data);
        } catch (err: any) {
            showAlert('Hata', err?.response?.data?.detail || 'Desteler yüklenemedi.');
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
            const resp = await apiClient.post('/decks/', { name: newDeckName.trim() });
            if (excelFile) {
                setImporting(true);
                try {
                    const fd = new FormData();
                    fd.append('file', excelFile, excelFile.name);
                    const ir = await apiClient.post(`/decks/${resp.data.id}/import-excel`, fd, {
                        headers: { 'Content-Type': 'multipart/form-data' },
                    });
                    setImportResult(ir.data);
                } catch (err: any) {
                    showAlert(
                        'Uyarı',
                        err?.response?.data?.detail || 'Deste oluşturuldu ancak Excel içe aktarma başarısız oldu.'
                    );
                } finally {
                    setImporting(false);
                }
            }
            setNewDeckName('');
            setExcelFile(null);
            if (!excelFile) setCreateVisible(false);
            await fetchDecks();
        } catch {
            showAlert('Hata', 'Deste oluşturulamadı.');
        } finally {
            setCreating(false);
        }
    };

    const closeCreate = () => {
        setCreateVisible(false);
        setNewDeckName('');
        setExcelFile(null);
        setImportResult(null);
    };

    const handleRenameDeck = async () => {
        if (!editingDeck || !editDeckName.trim()) return;
        setRenaming(true);
        try {
            await apiClient.put(`/decks/${editingDeck.id}`, { name: editDeckName.trim() });
            setDecks((prev) =>
                prev.map((d) => (d.id === editingDeck.id ? { ...d, name: editDeckName.trim() } : d))
            );
            setEditingDeck(null);
            setEditDeckName('');
        } catch {
            showAlert('Hata', 'Deste adı güncellenemedi.');
        } finally {
            setRenaming(false);
        }
    };

    const handleCloneSharedDeck = async () => {
        const code = shareCode.trim();
        if (!code) return;
        setCloning(true);
        try {
            const resp = await apiClient.post(`/decks/shared/${encodeURIComponent(code)}/clone`);
            setCloneVisible(false);
            setShareCode('');
            await fetchDecks();
            showAlert('Başarılı', `"${resp.data.name}" destesi hesabınıza eklendi!`);
        } catch (err: any) {
            showAlert('Hata', err?.response?.data?.detail || 'Paylaşılan deste bulunamadı.');
        } finally {
            setCloning(false);
        }
    };

    const openDeckPicker = async () => {
        if (!manualFront.trim() || !manualBack.trim()) {
            showAlert('Eksik Bilgi', 'Kelime ve Türkçe karşılığı gerekli.');
            return;
        }
        setDeckPickerVisible(true);
        setFetchingDecks(true);
        try {
            const resp = await apiClient.get('/decks/');
            setDecks(resp.data);
        } catch {
            showAlert('Hata', 'Desteler yüklenemedi.');
            setDeckPickerVisible(false);
        } finally {
            setFetchingDecks(false);
        }
    };

    const addManualCard = async (deck: Deck) => {
        setAddingCard(true);
        try {
            await apiClient.post(`/decks/${deck.id}/cards`, {
                front: manualFront.trim(),
                back: manualBack.trim(),
                context: manualContext.trim() || undefined,
            });
            const addedFront = manualFront.trim();
            setDeckPickerVisible(false);
            setManualVisible(false);
            setManualFront('');
            setManualBack('');
            setManualContext('');
            await fetchDecks();
            showAlert('Başarılı', `"${addedFront}" → "${deck.name}" destesine eklendi.`);
        } catch {
            showAlert('Hata', 'Kelime eklenemedi.');
        } finally {
            setAddingCard(false);
        }
    };

    const deleteDeck = (deck: Deck) =>
        confirmAction(
            'Desteyi Sil',
            `"${deck.name}" ve içindeki tüm kelimeler silinsin mi?`,
            async () => {
                try {
                    await apiClient.delete(`/decks/${deck.id}`);
                    setDecks((prev) => prev.filter((d) => d.id !== deck.id));
                } catch (err: any) {
                    showAlert('Hata', `Silinemedi: ${err?.message ?? '?'}`);
                }
            },
            'Sil'
        );

    const renderItem = ({ item, index }: { item: Deck; index: number }) => {
        const color = COVER_COLORS[index % COVER_COLORS.length];
        const dueCount = item.due_count ?? 0;

        return (
            <View style={s.card}>
                <TouchableOpacity
                    style={s.cardInner}
                    onPress={() => navigation.navigate('DeckDetail', { deckId: item.id, deckName: item.name })}
                    activeOpacity={0.8}
                >
                    <View style={[s.cover, { backgroundColor: color }]}>
                        <Text style={s.initial}>{item.name.charAt(0).toUpperCase()}</Text>
                    </View>
                    <View style={s.info}>
                        <Text style={s.deckName} numberOfLines={1}>
                            {item.name}
                        </Text>
                        <View style={s.metaRow}>
                            <Text style={s.cardCount}>{item.cards?.length || 0} kelime</Text>
                            {dueCount > 0 && (
                                <View style={s.dueBadge}>
                                    <Clock size={11} color={colors.primary} />
                                    <Text style={s.dueBadgeTxt}>{dueCount} tekrar</Text>
                                </View>
                            )}
                        </View>
                    </View>
                </TouchableOpacity>

                <TouchableOpacity
                    style={s.iconActionBtn}
                    onPress={() => {
                        setEditingDeck(item);
                        setEditDeckName(item.name);
                    }}
                    accessibilityLabel="Desteyi yeniden adlandır"
                >
                    <Edit3 size={17} color={colors.textSecondary} />
                </TouchableOpacity>

                <TouchableOpacity
                    style={s.iconActionBtn}
                    onPress={() => deleteDeck(item)}
                    accessibilityLabel="Desteyi sil"
                >
                    <X size={20} color={colors.danger} />
                </TouchableOpacity>
            </View>
        );
    };

    return (
        <View style={s.container}>
            {Platform.OS === 'web' && (
                <input
                    ref={excelInputRef}
                    type="file"
                    accept=".xlsx"
                    style={{ display: 'none' }}
                    onChange={(e: any) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const ext = file.name.split('.').pop()?.toLowerCase();
                        if (ext === 'xlsx') {
                            setExcelFile(file);
                            if (!newDeckName.trim()) setNewDeckName(file.name.replace(/\.[^/.]+$/, ''));
                        } else {
                            showAlert('Geçersiz Dosya', 'Yalnızca .xlsx dosyaları desteklenir.');
                        }
                        e.target.value = '';
                    }}
                />
            )}

            <View style={[s.header, { padding: isMobile ? spacing.md : spacing.lg }]}>
                <View>
                    <Text style={[s.headerTitle, { fontSize: isMobile ? 22 : 28 }]}>Destelerim</Text>
                    <Text style={s.headerSub}>{decks.length} deste</Text>
                </View>

                <View style={s.headerActions}>
                    <TouchableOpacity
                        style={s.importCodeBtn}
                        onPress={() => setCloneVisible(true)}
                        accessibilityLabel="Paylaşım kodu ile deste ekle"
                    >
                        <Download size={15} color={colors.textPrimary} />
                        {!isMobile && <Text style={s.importCodeTxt}>Kodla Ekle</Text>}
                    </TouchableOpacity>

                    <TouchableOpacity style={s.newBtn} onPress={() => setCreateVisible(true)}>
                        <Plus size={16} color={colors.bg} />
                        <Text style={s.newBtnTxt}>Yeni Deste</Text>
                    </TouchableOpacity>
                </View>
            </View>

            {loading ? (
                <View style={s.center}>
                    <ActivityIndicator size="large" color={colors.primary} />
                </View>
            ) : decks.length === 0 ? (
                <View style={s.empty}>
                    <Library size={64} color={colors.textMuted} style={{ marginBottom: 16 }} />
                    <Text style={s.emptyTitle}>Henüz deste yok</Text>
                    <Text style={s.emptyText}>İlk desteni oluştur veya bir paylaşım kodu ile başla!</Text>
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

            {/* Create Deck Modal */}
            <Modal visible={createVisible} transparent animationType="fade" onRequestClose={closeCreate}>
                <ModalBox onClose={closeCreate}>
                    {importResult ? (
                        <View style={{ alignItems: 'center', paddingVertical: 8 }}>
                            <CheckCircle size={48} color={colors.success} style={{ marginBottom: 12 }} />
                            <Text style={s.modalTitle}>İçe Aktarma Tamam!</Text>
                            <Text style={{ color: colors.success, fontSize: 15, marginBottom: 24 }}>
                                {importResult.imported} kelime eklendi
                            </Text>
                            <TouchableOpacity style={[s.confirmBtn, { width: '100%' }]} onPress={closeCreate}>
                                <Text style={s.confirmTxt}>Tamam</Text>
                            </TouchableOpacity>
                        </View>
                    ) : importing ? (
                        <View style={{ alignItems: 'center', paddingVertical: 32 }}>
                            <ActivityIndicator size="large" color={colors.primary} />
                            <Text style={{ color: colors.textSecondary, marginTop: 16 }}>Excel içe aktarılıyor...</Text>
                        </View>
                    ) : (
                        <>
                            <Text style={s.modalTitle}>Yeni Deste Oluştur</Text>
                            <TextInput
                                style={s.input}
                                placeholder="Deste adı"
                                placeholderTextColor={colors.textMuted}
                                value={newDeckName}
                                onChangeText={setNewDeckName}
                                autoFocus
                                onSubmitEditing={() => void createDeck()}
                            />

                            {Platform.OS === 'web' && (
                                <View style={s.excelSec}>
                                    <View style={s.divRow}>
                                        <View style={s.divLine} />
                                        <Text style={s.divTxt}>Excel ile toplu ekle</Text>
                                        <View style={s.divLine} />
                                    </View>
                                    <TouchableOpacity
                                        style={[s.excelBtn, excelFile && s.excelBtnOn]}
                                        onPress={() => excelInputRef.current?.click()}
                                        activeOpacity={0.7}
                                    >
                                        <FileSpreadsheet
                                            size={24}
                                            color={excelFile ? colors.primary : colors.textPrimary}
                                            style={{ marginRight: 12 }}
                                        />
                                        <View style={{ flex: 1 }}>
                                            <Text style={s.excelBtnTxt}>
                                                {excelFile ? excelFile.name : 'Excel Dosyası Seç (.xlsx)'}
                                            </Text>
                                            <Text style={s.excelHint}>
                                                {excelFile ? 'Değiştirmek için tıkla' : 'Kelime | Anlam | Açıklama'}
                                            </Text>
                                        </View>
                                        {excelFile && (
                                            <TouchableOpacity style={s.excelRm} onPress={() => setExcelFile(null)}>
                                                <X size={14} color="#fff" strokeWidth={3} />
                                            </TouchableOpacity>
                                        )}
                                    </TouchableOpacity>
                                </View>
                            )}

                            <View style={s.btnRow}>
                                <TouchableOpacity style={s.cancelBtn} onPress={closeCreate}>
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
                                        <Text style={s.confirmTxt}>{excelFile ? 'Oluştur & Aktar' : 'Oluştur'}</Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </>
                    )}
                </ModalBox>
            </Modal>

            {/* Rename Deck Modal */}
            <Modal
                visible={!!editingDeck}
                transparent
                animationType="fade"
                onRequestClose={() => setEditingDeck(null)}
            >
                <ModalBox onClose={() => setEditingDeck(null)}>
                    <Text style={s.modalTitle}>Desteyi Yeniden Adlandır</Text>
                    <TextInput
                        style={s.input}
                        placeholder="Yeni deste adı"
                        placeholderTextColor={colors.textMuted}
                        value={editDeckName}
                        onChangeText={setEditDeckName}
                        autoFocus
                        onSubmitEditing={() => void handleRenameDeck()}
                    />
                    <View style={s.btnRow}>
                        <TouchableOpacity style={s.cancelBtn} onPress={() => setEditingDeck(null)}>
                            <Text style={s.cancelTxt}>İptal</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[s.confirmBtn, !editDeckName.trim() && s.disabled]}
                            onPress={() => void handleRenameDeck()}
                            disabled={!editDeckName.trim() || renaming}
                        >
                            {renaming ? (
                                <ActivityIndicator color={colors.bg} size="small" />
                            ) : (
                                <Text style={s.confirmTxt}>Kaydet</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </ModalBox>
            </Modal>

            {/* Clone Shared Deck Modal */}
            <Modal
                visible={cloneVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setCloneVisible(false)}
            >
                <ModalBox onClose={() => setCloneVisible(false)}>
                    <Text style={s.modalTitle}>Paylaşılan Desteyi Ekle</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 13, marginBottom: 14 }}>
                        Bir arkadaşının paylaştığı deste kodunu girerek tüm kartları kendi hesabına kopyalayabilirsin.
                    </Text>
                    <TextInput
                        style={s.input}
                        placeholder="Paylaşım kodu (örn. aB3xK9pQ)"
                        placeholderTextColor={colors.textMuted}
                        value={shareCode}
                        onChangeText={setShareCode}
                        autoCapitalize="none"
                        autoCorrect={false}
                        onSubmitEditing={() => void handleCloneSharedDeck()}
                    />
                    <View style={s.btnRow}>
                        <TouchableOpacity style={s.cancelBtn} onPress={() => setCloneVisible(false)}>
                            <Text style={s.cancelTxt}>İptal</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[s.confirmBtn, !shareCode.trim() && s.disabled]}
                            onPress={() => void handleCloneSharedDeck()}
                            disabled={!shareCode.trim() || cloning}
                        >
                            {cloning ? (
                                <ActivityIndicator color={colors.bg} size="small" />
                            ) : (
                                <Text style={s.confirmTxt}>Kopyala</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </ModalBox>
            </Modal>

            {/* FAB */}
            <TouchableOpacity
                style={s.fab}
                onPress={() => setManualVisible(true)}
                activeOpacity={0.85}
                accessibilityLabel="Manuel kelime ekle"
            >
                <Plus size={30} color={colors.bg} />
            </TouchableOpacity>

            {/* Manual Card Modal */}
            <Modal
                visible={manualVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setManualVisible(false)}
            >
                <ModalBox onClose={() => setManualVisible(false)}>
                    <Text style={s.modalTitle}>Manuel Kelime Ekle</Text>
                    <TextInput
                        style={s.input}
                        placeholder="Kelime (İngilizce)"
                        placeholderTextColor={colors.textMuted}
                        value={manualFront}
                        onChangeText={setManualFront}
                    />
                    <TextInput
                        style={s.input}
                        placeholder="Türkçe karşılığı"
                        placeholderTextColor={colors.textMuted}
                        value={manualBack}
                        onChangeText={setManualBack}
                    />
                    <TextInput
                        style={[s.input, { minHeight: 72 }]}
                        placeholder="Örnek cümle veya açıklama (opsiyonel)"
                        placeholderTextColor={colors.textMuted}
                        value={manualContext}
                        onChangeText={setManualContext}
                        multiline
                        numberOfLines={3}
                    />
                    <View style={s.btnRow}>
                        <TouchableOpacity
                            style={s.cancelBtn}
                            onPress={() => {
                                setManualVisible(false);
                                setManualFront('');
                                setManualBack('');
                                setManualContext('');
                            }}
                        >
                            <Text style={s.cancelTxt}>İptal</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[s.confirmBtn, (!manualFront.trim() || !manualBack.trim()) && s.disabled]}
                            onPress={() => void openDeckPicker()}
                            disabled={!manualFront.trim() || !manualBack.trim()}
                        >
                            <Text style={s.confirmTxt}>Desteyi Seç</Text>
                        </TouchableOpacity>
                    </View>
                </ModalBox>
            </Modal>

            {/* Deck Picker Modal */}
            <Modal
                visible={deckPickerVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setDeckPickerVisible(false)}
            >
                <ModalBox onClose={() => setDeckPickerVisible(false)}>
                    <Text style={s.modalTitle}>Hangi desteye ekleyelim?</Text>
                    {fetchingDecks ? (
                        <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />
                    ) : decks.length === 0 ? (
                        <View style={{ alignItems: 'center', paddingVertical: 16 }}>
                            <Text style={{ color: colors.textMuted, textAlign: 'center', marginBottom: 16 }}>
                                Henüz desten yok.{'\n'}Önce bir deste oluştur.
                            </Text>
                            <TouchableOpacity
                                style={[s.confirmBtn, { paddingHorizontal: 20 }]}
                                onPress={() => {
                                    setDeckPickerVisible(false);
                                    setCreateVisible(true);
                                }}
                            >
                                <Text style={s.confirmTxt}>+ Yeni Deste</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <FlatList
                            data={decks}
                            keyExtractor={(d) => d.id.toString()}
                            style={{ maxHeight: 300 }}
                            renderItem={({ item, index }) => (
                                <TouchableOpacity
                                    style={s.deckOpt}
                                    onPress={() => void addManualCard(item)}
                                    disabled={addingCard}
                                >
                                    <View style={[s.deckDot, { backgroundColor: COVER_COLORS[index % COVER_COLORS.length] }]} />
                                    <Text style={s.deckOptTxt}>{item.name}</Text>
                                    {addingCard && <ActivityIndicator size="small" color={colors.primary} />}
                                </TouchableOpacity>
                            )}
                        />
                    )}
                    <TouchableOpacity
                        style={[s.cancelBtn, { marginTop: 16 }]}
                        onPress={() => setDeckPickerVisible(false)}
                    >
                        <Text style={s.cancelTxt}>İptal</Text>
                    </TouchableOpacity>
                </ModalBox>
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
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    importCodeBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        paddingVertical: 9,
        paddingHorizontal: 13,
        borderRadius: radius.full,
    },
    importCodeTxt: { color: colors.textPrimary, fontWeight: '600', fontSize: 13 },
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
        overflow: 'hidden',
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
    deckName: { ...typography.bodyBold, marginBottom: 4 },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    cardCount: { ...typography.caption },
    dueBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: colors.primaryDim,
        paddingVertical: 2,
        paddingHorizontal: 8,
        borderRadius: radius.full,
    },
    dueBadgeTxt: { fontSize: 11, fontWeight: '700', color: colors.primary },
    iconActionBtn: { paddingVertical: 16, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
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
        maxWidth: 480,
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
        marginBottom: 14,
        borderWidth: 1,
        borderColor: colors.border,
    },
    excelSec: { marginBottom: 16 },
    divRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    divLine: { flex: 1, height: 1, backgroundColor: colors.border },
    divTxt: { ...typography.label, marginHorizontal: 12 },
    excelBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.bg,
        borderRadius: radius.md,
        padding: 14,
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: colors.border,
    },
    excelBtnOn: { borderColor: colors.primary, borderStyle: 'solid', backgroundColor: colors.primaryDim },
    excelBtnTxt: { ...typography.bodyBold, marginBottom: 2 },
    excelHint: { ...typography.caption },
    excelRm: {
        width: 26,
        height: 26,
        borderRadius: 13,
        backgroundColor: colors.danger,
        alignItems: 'center',
        justifyContent: 'center',
    },
    btnRow: { flexDirection: 'row', gap: 12, marginTop: 4 },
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
    fab: {
        position: 'absolute',
        right: 20,
        bottom: 20,
        width: 58,
        height: 58,
        borderRadius: 29,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 6,
    },
    deckOpt: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    deckDot: { width: 12, height: 12, borderRadius: 6, marginRight: 14 },
    deckOptTxt: { flex: 1, ...typography.bodyBold },
});
