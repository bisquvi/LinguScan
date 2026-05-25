import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Dimensions, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { apiClient } from '../api/client';
import { colors, radius, spacing, typography } from '../theme';
import { BarChart2, CheckCircle, AlertTriangle, Layers, Award, Target, TrendingUp, Zap } from 'lucide-react-native';

const { width: SCREEN_W } = Dimensions.get('window');
const IS_MOBILE = SCREEN_W < 768;

interface DashboardData {
    total_cards: number;
    new_cards: number;
    learning_cards: number;
    review_cards: number;
    mastered_cards: number;
    total_quizzes: number;
    overall_success_rate: number;
    most_difficult_cards: { id: number; front: string; back: string }[];
    best_known_cards: { id: number; front: string; back: string }[];
}

export default function StatsScreen() {
    const [data, setData] = useState<DashboardData | null>(null);
    const [loading, setLoading] = useState(true);

    const fetchDashboard = async () => {
        setLoading(true);
        try {
            const resp = await apiClient.get('/dashboard');
            setData(resp.data);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    useFocusEffect(
        useCallback(() => { fetchDashboard(); }, [])
    );

    if (loading) {
        return (
            <View style={styles.loadingContainer}>
                <Text style={styles.loadingText}>İstatistikler Yükleniyor...</Text>
            </View>
        );
    }

    if (!data) {
        return (
            <View style={styles.loadingContainer}>
                <Text style={styles.loadingText}>Veri alınamadı.</Text>
            </View>
        );
    }

    const successRate = data.overall_success_rate ?? 0;
    const rateColor = successRate >= 70 ? colors.success : successRate >= 40 ? colors.warning : colors.danger;

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
            
            {/* ── Özet Header ─────────────────────── */}
            <View style={styles.header}>
                <View style={styles.headerTextWrap}>
                    <Text style={styles.headerTitle}>İlerleme Paneli</Text>
                    <Text style={styles.headerSub}>Öğrenme istatistiklerin ve genel durumun.</Text>
                </View>
                <View style={styles.headerIconWrap}>
                    <TrendingUp size={28} color={colors.primary} />
                </View>
            </View>

            {/* ── Ana Metrikler ─────────────────────── */}
            <View style={styles.mainMetricsRow}>
                {/* Başarı Oranı Kartı */}
                <View style={[styles.mainMetricCard, { flex: 2, backgroundColor: 'rgba(181,225,139,0.05)', borderColor: 'rgba(181,225,139,0.2)' }]}>
                    <View style={styles.metricHeader}>
                        <Target size={20} color={colors.primary} />
                        <Text style={styles.metricLabel}>Genel Başarı</Text>
                    </View>
                    <Text style={[styles.metricBigValue, { color: rateColor }]}>%{successRate.toFixed(1)}</Text>
                    <View style={styles.progressBarBg}>
                        <View style={[styles.progressBarFill, { width: `${successRate}%`, backgroundColor: rateColor }]} />
                    </View>
                </View>

                {/* Toplam Kart Kartı */}
                <View style={[styles.mainMetricCard, { flex: 1, backgroundColor: 'rgba(240,255,194,0.05)', borderColor: 'rgba(240,255,194,0.2)' }]}>
                    <View style={styles.metricHeader}>
                        <Layers size={20} color={colors.secondary} />
                    </View>
                    <Text style={[styles.metricBigValue, { color: colors.secondary, fontSize: 32 }]}>{data.total_cards}</Text>
                    <Text style={styles.metricLabel}>Toplam Kart</Text>
                </View>
            </View>

            {/* ── SR Dağılımı (4 Kutu) ──────────────── */}
            <Text style={styles.sectionTitle}>Kart Seviyeleri</Text>
            <View style={styles.grid}>
                <View style={styles.gridBox}>
                    <Zap size={20} color={colors.textMuted} style={styles.gridIcon} />
                    <Text style={styles.gridValue}>{data.new_cards}</Text>
                    <Text style={styles.gridLabel}>Yeni</Text>
                </View>
                <View style={styles.gridBox}>
                    <TrendingUp size={20} color={colors.warning} style={styles.gridIcon} />
                    <Text style={[styles.gridValue, { color: colors.warning }]}>{data.learning_cards}</Text>
                    <Text style={styles.gridLabel}>Öğreniliyor</Text>
                </View>
                <View style={styles.gridBox}>
                    <BarChart2 size={20} color={colors.secondary} style={styles.gridIcon} />
                    <Text style={[styles.gridValue, { color: colors.secondary }]}>{data.review_cards}</Text>
                    <Text style={styles.gridLabel}>Tekrar</Text>
                </View>
                <View style={styles.gridBox}>
                    <Award size={20} color={colors.success} style={styles.gridIcon} />
                    <Text style={[styles.gridValue, { color: colors.success }]}>{data.mastered_cards}</Text>
                    <Text style={styles.gridLabel}>Öğrenildi</Text>
                </View>
            </View>

            {/* ── Listeler ──────────────────────────── */}
            <View style={styles.listsContainer}>
                {/* En Zor Kelimeler */}
                <View style={styles.listCol}>
                    <View style={styles.listHeader}>
                        <AlertTriangle size={18} color={colors.danger} />
                        <Text style={styles.listTitle}>En Zorlanılanlar</Text>
                    </View>
                    {data.most_difficult_cards.length === 0 ? (
                        <Text style={styles.emptyListText}>Henüz yeterli veri yok.</Text>
                    ) : (
                        data.most_difficult_cards.map(card => (
                            <View key={card.id} style={[styles.wordCard, { borderLeftColor: colors.danger }]}>
                                <Text style={styles.wordFront}>{card.front}</Text>
                                <Text style={[styles.wordBack, { color: colors.danger }]}>{card.back}</Text>
                            </View>
                        ))
                    )}
                </View>

                {/* En İyi Bilinenler */}
                <View style={styles.listCol}>
                    <View style={styles.listHeader}>
                        <CheckCircle size={18} color={colors.success} />
                        <Text style={styles.listTitle}>En İyi Bilinenler</Text>
                    </View>
                    {data.best_known_cards.length === 0 ? (
                        <Text style={styles.emptyListText}>Henüz yeterli veri yok.</Text>
                    ) : (
                        data.best_known_cards.map(card => (
                            <View key={card.id} style={[styles.wordCard, { borderLeftColor: colors.success }]}>
                                <Text style={styles.wordFront}>{card.front}</Text>
                                <Text style={[styles.wordBack, { color: colors.success }]}>{card.back}</Text>
                            </View>
                        ))
                    )}
                </View>
            </View>

            <View style={{ height: 60 }} />
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.bg,
    },
    content: {
        padding: spacing.lg,
    },
    loadingContainer: {
        flex: 1,
        backgroundColor: colors.bg,
        justifyContent: 'center',
        alignItems: 'center',
    },
    loadingText: {
        color: colors.textMuted,
        fontSize: 16,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: spacing.xl,
    },
    headerTextWrap: {
        flex: 1,
    },
    headerTitle: {
        fontSize: 28,
        fontWeight: '800',
        color: colors.textPrimary,
        marginBottom: 4,
    },
    headerSub: {
        fontSize: 14,
        color: colors.textMuted,
    },
    headerIconWrap: {
        width: 56,
        height: 56,
        borderRadius: radius.xl,
        backgroundColor: 'rgba(181,225,139,0.1)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    mainMetricsRow: {
        flexDirection: 'row',
        gap: spacing.md,
        marginBottom: spacing.xl,
    },
    mainMetricCard: {
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.xl,
        padding: spacing.lg,
        justifyContent: 'center',
        ...(Platform.OS === 'web' ? { boxShadow: '0 8px 32px rgba(0,0,0,0.2)' } as any : {}),
    },
    metricHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 12,
    },
    metricLabel: {
        fontSize: 13,
        fontWeight: '600',
        color: colors.textMuted,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    metricBigValue: {
        fontSize: 42,
        fontWeight: '800',
        marginBottom: 16,
    },
    progressBarBg: {
        height: 8,
        backgroundColor: 'rgba(255,255,255,0.05)',
        borderRadius: 4,
        overflow: 'hidden',
    },
    progressBarFill: {
        height: '100%',
        borderRadius: 4,
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: '700',
        color: colors.textPrimary,
        marginBottom: spacing.md,
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: spacing.sm,
        marginBottom: spacing.xl,
    },
    gridBox: {
        flex: 1,
        minWidth: IS_MOBILE ? '45%' : '22%',
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        padding: spacing.md,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: 'center',
    },
    gridIcon: {
        marginBottom: 8,
    },
    gridValue: {
        fontSize: 24,
        fontWeight: '700',
        color: colors.textPrimary,
        marginBottom: 2,
    },
    gridLabel: {
        fontSize: 12,
        color: colors.textMuted,
        fontWeight: '500',
    },
    listsContainer: {
        flexDirection: IS_MOBILE ? 'column' : 'row',
        gap: spacing.lg,
    },
    listCol: {
        flex: 1,
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        padding: spacing.md,
        borderWidth: 1,
        borderColor: colors.border,
    },
    listHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: spacing.md,
        paddingBottom: spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: colors.borderActive,
    },
    listTitle: {
        fontSize: 15,
        fontWeight: '700',
        color: colors.textPrimary,
    },
    emptyListText: {
        color: colors.textMuted,
        fontSize: 13,
        fontStyle: 'italic',
        textAlign: 'center',
        paddingVertical: spacing.md,
    },
    wordCard: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: colors.bg,
        padding: 12,
        borderRadius: radius.md,
        marginBottom: 8,
        borderLeftWidth: 3,
    },
    wordFront: {
        fontSize: 15,
        fontWeight: '600',
        color: colors.textPrimary,
        flex: 1,
    },
    wordBack: {
        fontSize: 14,
        fontWeight: '500',
        flex: 1,
        textAlign: 'right',
    },
});
