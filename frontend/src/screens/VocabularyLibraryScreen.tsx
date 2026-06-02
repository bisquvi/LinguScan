import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, LayoutAnimation, UIManager, Platform, ScrollView } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { apiClient } from '../api/client';
import { colors, radius, spacing, typography } from '../theme';
import { Search, ChevronDown, ChevronUp, Book, MessageSquare, AlertCircle } from 'lucide-react-native';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface LibraryItem {
    id: string;
    original_id: number;
    type: 'word' | 'sentence';
    front: string;
    back: string;
    context: string | null;
    deck_name: string;
    deck_id: number;
    level: string | null;
}

export default function VocabularyLibraryScreen() {
    const [items, setItems] = useState<LibraryItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeTab, setActiveTab] = useState<'all' | 'word' | 'sentence'>('all');
    const [activeLevel, setActiveLevel] = useState<'all' | 'NEW' | 'LEARNING' | 'REVIEW' | 'MASTERED'>('all');
    const [expandedId, setExpandedId] = useState<string | null>(null);

    const fetchItems = async () => {
        setLoading(true);
        try {
            const resp = await apiClient.get('/library/all-items');
            setItems(resp.data);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    useFocusEffect(
        useCallback(() => {
            fetchItems();
        }, [])
    );

    const toggleExpand = (id: string) => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setExpandedId(prev => (prev === id ? null : id));
    };

    const getLevelColor = (level: string | null) => {
        if (!level) return colors.textMuted;
        switch (level) {
            case 'MASTERED': return colors.success;
            case 'REVIEW': return colors.secondary;
            case 'LEARNING': return colors.warning;
            case 'NEW': default: return colors.textMuted;
        }
    };

    const filteredItems = items.filter(item => {
        const matchesTab = activeTab === 'all' || item.type === activeTab;
        const matchesLevel = activeLevel === 'all' || (item.type === 'word' && item.level === activeLevel);
        const matchesSearch = item.front.toLowerCase().includes(searchQuery.toLowerCase()) ||
            item.back.toLowerCase().includes(searchQuery.toLowerCase());
        return matchesTab && matchesLevel && matchesSearch;
    });

    const renderItem = ({ item }: { item: LibraryItem }) => {
        const isExpanded = expandedId === item.id;
        const isWord = item.type === 'word';
        const Icon = isWord ? Book : MessageSquare;

        return (
            <TouchableOpacity
                style={[styles.card, isExpanded && styles.cardExpanded]}
                onPress={() => toggleExpand(item.id)}
                activeOpacity={0.8}
            >
                <View style={styles.cardHeader}>
                    <View style={styles.cardTitleRow}>
                        <Icon size={18} color={isWord ? colors.primary : colors.tertiary} style={{ marginRight: 8 }} />
                        <Text style={styles.cardFront} numberOfLines={isExpanded ? 0 : 1}>{item.front}</Text>
                    </View>
                    {isExpanded ? (
                        <ChevronUp size={20} color={colors.textMuted} />
                    ) : (
                        <ChevronDown size={20} color={colors.textMuted} />
                    )}
                </View>

                {isExpanded && (
                    <View style={styles.expandedContent}>
                        <View style={styles.divider} />
                        <Text style={styles.cardBack}>{item.back}</Text>

                        {!!item.context && (
                            <View style={styles.contextBox}>
                                <Text style={styles.contextText}>{item.context}</Text>
                            </View>
                        )}

                        <View style={styles.metaRow}>
                            <View style={styles.metaBadge}>
                                <Text style={styles.metaBadgeText}>{item.deck_name}</Text>
                            </View>
                            {isWord && item.level && (
                                <View style={[styles.metaBadge, { borderColor: getLevelColor(item.level), borderWidth: 1 }]}>
                                    <Text style={[styles.metaBadgeText, { color: getLevelColor(item.level) }]}>
                                        {item.level === 'NEW' ? 'Yeni' :
                                            item.level === 'LEARNING' ? 'Öğreniliyor' :
                                                item.level === 'REVIEW' ? 'Tekrar' : 'Öğrenildi'}
                                    </Text>
                                </View>
                            )}
                        </View>
                    </View>
                )}
            </TouchableOpacity>
        );
    };

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <View style={styles.searchBox}>
                    <Search size={20} color={colors.textMuted} />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Kelime veya cümle ara..."
                        placeholderTextColor={colors.textMuted}
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                    />
                </View>

                <View style={styles.tabsRow}>
                    <TouchableOpacity
                        style={[styles.tabBtn, activeTab === 'all' && styles.tabBtnActive]}
                        onPress={() => setActiveTab('all')}
                    >
                        <Text style={[styles.tabText, activeTab === 'all' && styles.tabTextActive]}>Tümü</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.tabBtn, activeTab === 'word' && styles.tabBtnActive]}
                        onPress={() => setActiveTab('word')}
                    >
                        <Text style={[styles.tabText, activeTab === 'word' && styles.tabTextActive]}>Kelimeler</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.tabBtn, activeTab === 'sentence' && styles.tabBtnActive]}
                        onPress={() => setActiveTab('sentence')}
                    >
                        <Text style={[styles.tabText, activeTab === 'sentence' && styles.tabTextActive]}>Cümleler</Text>
                    </TouchableOpacity>
                </View>

                {activeTab !== 'sentence' && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.levelTabsRow} contentContainerStyle={styles.levelTabsContent}>
                        <TouchableOpacity
                            style={[styles.levelTabBtn, activeLevel === 'all' && styles.levelTabBtnActive]}
                            onPress={() => setActiveLevel('all')}
                        >
                            <Text style={[styles.levelTabText, activeLevel === 'all' && styles.levelTabTextActive]}>Tüm Durumlar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.levelTabBtn, activeLevel === 'NEW' && styles.levelTabBtnActive]}
                            onPress={() => setActiveLevel('NEW')}
                        >
                            <Text style={[styles.levelTabText, activeLevel === 'NEW' && styles.levelTabTextActive]}>Yeni</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.levelTabBtn, activeLevel === 'LEARNING' && styles.levelTabBtnActive]}
                            onPress={() => setActiveLevel('LEARNING')}
                        >
                            <Text style={[styles.levelTabText, activeLevel === 'LEARNING' && styles.levelTabTextActive]}>Öğreniliyor</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.levelTabBtn, activeLevel === 'REVIEW' && styles.levelTabBtnActive]}
                            onPress={() => setActiveLevel('REVIEW')}
                        >
                            <Text style={[styles.levelTabText, activeLevel === 'REVIEW' && styles.levelTabTextActive]}>Tekrar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.levelTabBtn, activeLevel === 'MASTERED' && styles.levelTabBtnActive]}
                            onPress={() => setActiveLevel('MASTERED')}
                        >
                            <Text style={[styles.levelTabText, activeLevel === 'MASTERED' && styles.levelTabTextActive]}>Öğrenildi</Text>
                        </TouchableOpacity>
                    </ScrollView>
                )}
            </View>

            {loading ? (
                <View style={styles.emptyContainer}>
                    <Text style={styles.emptyText}>Yükleniyor...</Text>
                </View>
            ) : filteredItems.length === 0 ? (
                <View style={styles.emptyContainer}>
                    <AlertCircle size={48} color={colors.textMuted} style={{ marginBottom: 16 }} />
                    <Text style={styles.emptyText}>
                        {searchQuery ? "Aramanızla eşleşen sonuç bulunamadı." : "Henüz hiç kartınız yok."}
                    </Text>
                </View>
            ) : (
                <FlatList
                    data={filteredItems}
                    keyExtractor={item => item.id}
                    renderItem={renderItem}
                    contentContainerStyle={styles.listContent}
                    showsVerticalScrollIndicator={false}
                    initialNumToRender={15}
                    maxToRenderPerBatch={15}
                    windowSize={5}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.bg,
    },
    header: {
        padding: spacing.md,
        backgroundColor: colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        gap: spacing.md,
    },
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.bg,
        borderRadius: radius.md,
        paddingHorizontal: spacing.md,
        height: 48,
        borderWidth: 1,
        borderColor: colors.border,
    },
    searchInput: {
        flex: 1,
        marginLeft: spacing.sm,
        color: colors.textPrimary,
        fontSize: 16,
        ...(Platform.OS === 'web' && { outlineStyle: 'none' as any }),
    },
    tabsRow: {
        flexDirection: 'row',
        gap: spacing.sm,
    },
    tabBtn: {
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderRadius: radius.full,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
    },
    tabBtnActive: {
        backgroundColor: colors.primaryDim,
        borderColor: colors.primary,
    },
    tabText: {
        fontSize: 14,
        fontWeight: '600',
        color: colors.textMuted,
    },
    tabTextActive: {
        color: colors.primary,
    },
    levelTabsRow: {
        maxHeight: 36,
    },
    levelTabsContent: {
        flexDirection: 'row',
        gap: spacing.sm,
        paddingRight: spacing.md,
    },
    levelTabBtn: {
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceHigh,
        borderWidth: 1,
        borderColor: colors.border,
    },
    levelTabBtnActive: {
        backgroundColor: colors.secondaryDim,
        borderColor: colors.secondary,
    },
    levelTabText: {
        fontSize: 13,
        fontWeight: '600',
        color: colors.textMuted,
    },
    levelTabTextActive: {
        color: colors.secondary,
    },
    listContent: {
        padding: spacing.md,
        gap: spacing.sm,
        paddingBottom: 40,
    },
    card: {
        backgroundColor: colors.surface,
        borderRadius: radius.md,
        padding: spacing.md,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
    },
    cardExpanded: {
        borderColor: colors.primaryDim,
        backgroundColor: colors.surfaceActive,
    },
    cardHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    cardTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
        marginRight: 12,
    },
    cardFront: {
        fontSize: 16,
        fontWeight: '700',
        color: colors.textPrimary,
        flexShrink: 1,
    },
    expandedContent: {
        marginTop: spacing.sm,
    },
    divider: {
        height: 1,
        backgroundColor: colors.border,
        marginBottom: spacing.sm,
    },
    cardBack: {
        fontSize: 15,
        color: colors.textSecondary,
        marginBottom: spacing.sm,
    },
    contextBox: {
        backgroundColor: 'rgba(0,0,0,0.2)',
        padding: spacing.sm,
        borderRadius: radius.sm,
        marginBottom: spacing.sm,
    },
    contextText: {
        fontSize: 13,
        color: colors.textMuted,
        fontStyle: 'italic',
    },
    metaRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    metaBadge: {
        backgroundColor: colors.bg,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: radius.sm,
    },
    metaBadgeText: {
        fontSize: 11,
        fontWeight: '700',
        color: colors.textMuted,
        textTransform: 'uppercase',
    },
    emptyContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 32,
    },
    emptyText: {
        fontSize: 15,
        color: colors.textMuted,
        textAlign: 'center',
    },
});
