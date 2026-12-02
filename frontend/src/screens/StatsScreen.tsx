import React, { useCallback, useContext, useState } from 'react';
import {
    ActivityIndicator,
    ScrollView,
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
    AlertTriangle,
    Award,
    BarChart2,
    CheckCircle,
    Clock,
    Flame,
    Layers,
    Lock,
    Target,
    TrendingUp,
    Zap,
} from 'lucide-react-native';

import { apiClient } from '../api/client';
import { AuthContext } from '../context/AuthContext';
import { colors, radius, spacing } from '../theme';

interface DailyProgressPoint {
    date: string;
    label: string;
    reviews: number;
    correct: number;
}

interface DashboardData {
    total_cards: number;
    new_cards: number;
    learning_cards: number;
    review_cards: number;
    mastered_cards: number;
    due_cards?: number;
    total_quizzes: number;
    overall_success_rate: number;
    streak_days?: number;
    today_reviews?: number;
    daily_goal?: number;
    daily_progress?: DailyProgressPoint[];
    most_difficult_cards: { id: number; front: string; back: string }[];
    best_known_cards: { id: number; front: string; back: string }[];
}

export default function StatsScreen() {
    const { user } = useContext(AuthContext);
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const [data, setData] = useState<DashboardData | null>(null);
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const fetchDashboard = async () => {
        if (!user) {
            setLoading(false);
            return;
        }
        setLoading(true);
        setErrorMsg(null);
        try {
            const resp = await apiClient.get('/dashboard');
            setData(resp.data);
        } catch {
            setErrorMsg('İstatistik verileri alınamadı. Lütfen tekrar deneyin.');
        } finally {
            setLoading(false);
        }
    };

    useFocusEffect(
        useCallback(() => {
            void fetchDashboard();
        }, [user])
    );

    if (!user) {
        return (
            <View style={styles.loadingContainer}>
                <Lock size={48} color={colors.textMuted} style={{ marginBottom: 14 }} />
                <Text style={styles.emptyHeading}>Giriş Gerekli</Text>
                <Text style={styles.loadingText}>İstatistiklerini görmek için hesabına giriş yapmalısın.</Text>
            </View>
        );
    }

    if (loading) {
        return (
            <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={[styles.loadingText, { marginTop: 12 }]}>İstatistikler Yükleniyor...</Text>
            </View>
        );
    }

    if (errorMsg || !data) {
        return (
            <View style={styles.loadingContainer}>
                <Text style={styles.loadingText}>{errorMsg || 'Veri alınamadı.'}</Text>
            </View>
        );
    }

    const successRate = data.overall_success_rate ?? 0;
    const rateColor = successRate >= 70 ? colors.success : successRate >= 40 ? colors.warning : colors.danger;
    const streakDays = data.streak_days ?? 0;
    const todayReviews = data.today_reviews ?? 0;
    const dailyGoal = data.daily_goal ?? 10;
    const dueCards = data.due_cards ?? 0;
    const goalPct = Math.min(100, Math.round((todayReviews / Math.max(dailyGoal, 1)) * 100));

    const weeklyPoints = data.daily_progress ?? [];
    const maxReviews = Math.max(1, ...weeklyPoints.map((p) => p.reviews));

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={[styles.content, { padding: isMobile ? spacing.md : spacing.lg }]}
            showsVerticalScrollIndicator={false}
        >
            {/* Header */}
            <View style={styles.header}>
                <View style={styles.headerTextWrap}>
                    <Text style={styles.headerTitle}>İlerleme Paneli</Text>
                    <Text style={styles.headerSub}>Haftalık tekrar grafiğin, serin ve kart dağılımın.</Text>
                </View>
                <View style={styles.streakBadge}>
                    <Flame size={20} color={colors.warning} />
                    <Text style={styles.streakText}>{streakDays} gün</Text>
                </View>
            </View>

            {/* Daily Goal & Due Summary */}
            <View style={styles.goalCard}>
                <View style={styles.goalHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Target size={18} color={colors.primary} />
                        <Text style={styles.goalTitle}>Günlük Hedef</Text>
                    </View>
                    <Text style={styles.goalCount}>
                        {todayReviews} / {dailyGoal} tekrar
                    </Text>
                </View>
                <View style={styles.progressBarBg}>
                    <View style={[styles.progressBarFill, { width: `${goalPct}%`, backgroundColor: colors.primary }]} />
                </View>
                <View style={styles.goalFooter}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Clock size={14} color={colors.secondary} />
                        <Text style={styles.goalMeta}>{dueCards} kart bugün tekrar bekliyor</Text>
                    </View>
                    <Text style={styles.goalMeta}>{data.total_quizzes} quiz tamamlandı</Text>
                </View>
            </View>

            {/* Weekly Activity Bar Chart */}
            {weeklyPoints.length > 0 && (
                <View style={styles.chartCard}>
                    <View style={styles.chartHeader}>
                        <BarChart2 size={18} color={colors.primary} />
                        <Text style={styles.chartTitle}>Son 7 Gün Tekrar Grafiği</Text>
                    </View>
                    <View style={styles.barsRow}>
                        {weeklyPoints.map((pt) => {
                            const heightPct = pt.reviews > 0 ? Math.max(12, Math.round((pt.reviews / maxReviews) * 100)) : 4;
                            return (
                                <View key={pt.date} style={styles.barCol}>
                                    <Text style={styles.barCount}>{pt.reviews > 0 ? pt.reviews : ''}</Text>
                                    <View style={styles.barTrack}>
                                        <View
                                            style={[
                                                styles.barFill,
                                                {
                                                    height: `${heightPct}%`,
                                                    backgroundColor: pt.reviews > 0 ? colors.primary : colors.surfaceHigh,
                                                },
                                            ]}
                                        />
                                    </View>
                                    <Text style={styles.barLabel}>{pt.label}</Text>
                                </View>
                            );
                        })}
                    </View>
                </View>
            )}

            {/* Main Metrics */}
            <View style={[styles.mainMetricsRow, isMobile && { flexDirection: 'column' }]}>
                <View style={[styles.mainMetricCard, { flex: 2, borderColor: 'rgba(181,225,139,0.25)' }]}>
                    <View style={styles.metricHeader}>
                        <TrendingUp size={18} color={colors.primary} />
                        <Text style={styles.metricLabel}>Genel Başarı Oranı</Text>
                    </View>
                    <Text style={[styles.metricBigValue, { color: rateColor }]}>%{successRate.toFixed(1)}</Text>
                    <View style={styles.progressBarBg}>
                        <View
                            style={[
                                styles.progressBarFill,
                                { width: `${Math.min(100, successRate)}%`, backgroundColor: rateColor },
                            ]}
                        />
                    </View>
                </View>

                <View style={[styles.mainMetricCard, { flex: 1, borderColor: 'rgba(240,255,194,0.22)' }]}>
                    <View style={styles.metricHeader}>
                        <Layers size={18} color={colors.secondary} />
                        <Text style={styles.metricLabel}>Toplam Kart</Text>
                    </View>
                    <Text style={[styles.metricBigValue, { color: colors.secondary, fontSize: 36, marginBottom: 4 }]}>
                        {data.total_cards}
                    </Text>
                    <Text style={styles.goalMeta}>{data.mastered_cards} öğrenildi</Text>
                </View>
            </View>

            {/* SRS Level Breakdown */}
            <Text style={styles.sectionTitle}>Kart Seviyeleri</Text>
            <View style={styles.grid}>
                <View style={[styles.gridBox, { minWidth: isMobile ? '45%' : '22%' }]}>
                    <Zap size={20} color={colors.textMuted} style={styles.gridIcon} />
                    <Text style={styles.gridValue}>{data.new_cards}</Text>
                    <Text style={styles.gridLabel}>Yeni</Text>
                </View>
                <View style={[styles.gridBox, { minWidth: isMobile ? '45%' : '22%' }]}>
                    <TrendingUp size={20} color={colors.warning} style={styles.gridIcon} />
                    <Text style={[styles.gridValue, { color: colors.warning }]}>{data.learning_cards}</Text>
                    <Text style={styles.gridLabel}>Öğreniliyor</Text>
                </View>
                <View style={[styles.gridBox, { minWidth: isMobile ? '45%' : '22%' }]}>
                    <BarChart2 size={20} color={colors.secondary} style={styles.gridIcon} />
                    <Text style={[styles.gridValue, { color: colors.secondary }]}>{data.review_cards}</Text>
                    <Text style={styles.gridLabel}>Tekrar</Text>
                </View>
                <View style={[styles.gridBox, { minWidth: isMobile ? '45%' : '22%' }]}>
                    <Award size={20} color={colors.success} style={styles.gridIcon} />
                    <Text style={[styles.gridValue, { color: colors.success }]}>{data.mastered_cards}</Text>
                    <Text style={styles.gridLabel}>Öğrenildi</Text>
                </View>
            </View>

            {/* Difficult vs Best Known */}
            <View style={[styles.listsContainer, { flexDirection: isMobile ? 'column' : 'row' }]}>
                <View style={styles.listCol}>
                    <View style={styles.listHeader}>
                        <AlertTriangle size={18} color={colors.danger} />
                        <Text style={styles.listTitle}>En Zorlanılanlar</Text>
                    </View>
                    {data.most_difficult_cards.length === 0 ? (
                        <Text style={styles.emptyListText}>Henüz yeterli quiz verisi yok.</Text>
                    ) : (
                        data.most_difficult_cards.map((card) => (
                            <View key={card.id} style={[styles.wordCard, { borderLeftColor: colors.danger }]}>
                                <Text style={styles.wordFront}>{card.front}</Text>
                                <Text style={[styles.wordBack, { color: colors.danger }]}>{card.back}</Text>
                            </View>
                        ))
                    )}
                </View>

                <View style={styles.listCol}>
                    <View style={styles.listHeader}>
                        <CheckCircle size={18} color={colors.success} />
                        <Text style={styles.listTitle}>En İyi Bilinenler</Text>
                    </View>
                    {data.best_known_cards.length === 0 ? (
                        <Text style={styles.emptyListText}>Henüz yeterli quiz verisi yok.</Text>
                    ) : (
                        data.best_known_cards.map((card) => (
                            <View key={card.id} style={[styles.wordCard, { borderLeftColor: colors.success }]}>
                                <Text style={styles.wordFront}>{card.front}</Text>
                                <Text style={[styles.wordBack, { color: colors.success }]}>{card.back}</Text>
                            </View>
                        ))
                    )}
                </View>
            </View>

            <View style={{ height: 48 }} />
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    content: { maxWidth: 960, width: '100%', alignSelf: 'center' },
    loadingContainer: {
        flex: 1,
        backgroundColor: colors.bg,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    emptyHeading: { fontSize: 20, fontWeight: '800', color: colors.textPrimary, marginBottom: 8 },
    loadingText: { color: colors.textMuted, fontSize: 15, textAlign: 'center' },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: spacing.lg,
    },
    headerTextWrap: { flex: 1, marginRight: 12 },
    headerTitle: { fontSize: 26, fontWeight: '800', color: colors.textPrimary, marginBottom: 4 },
    headerSub: { fontSize: 14, color: colors.textMuted },
    streakBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: `${colors.warning}55`,
        paddingVertical: 8,
        paddingHorizontal: 14,
        borderRadius: radius.full,
    },
    streakText: { fontSize: 15, fontWeight: '800', color: colors.warning },
    goalCard: {
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.xl,
        padding: spacing.lg,
        marginBottom: spacing.lg,
    },
    goalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    goalTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
    goalCount: { fontSize: 14, fontWeight: '700', color: colors.primary },
    goalFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 12,
    },
    goalMeta: { fontSize: 12, color: colors.textMuted, fontWeight: '500' },
    chartCard: {
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.xl,
        padding: spacing.lg,
        marginBottom: spacing.lg,
    },
    chartHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 18,
    },
    chartTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
    barsRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        height: 140,
        gap: 8,
    },
    barCol: {
        flex: 1,
        alignItems: 'center',
        height: '100%',
        justifyContent: 'flex-end',
    },
    barCount: { fontSize: 11, fontWeight: '700', color: colors.primary, marginBottom: 4, minHeight: 14 },
    barTrack: {
        width: '72%',
        maxWidth: 34,
        height: 92,
        backgroundColor: colors.bg,
        borderRadius: radius.sm,
        justifyContent: 'flex-end',
        overflow: 'hidden',
    },
    barFill: {
        width: '100%',
        borderRadius: radius.sm,
    },
    barLabel: { fontSize: 11, color: colors.textMuted, fontWeight: '600', marginTop: 6 },
    mainMetricsRow: {
        flexDirection: 'row',
        gap: spacing.md,
        marginBottom: spacing.lg,
    },
    mainMetricCard: {
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.xl,
        padding: spacing.lg,
        justifyContent: 'center',
    },
    metricHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
    metricLabel: {
        fontSize: 12,
        fontWeight: '700',
        color: colors.textMuted,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    metricBigValue: { fontSize: 38, fontWeight: '800', marginBottom: 14 },
    progressBarBg: {
        height: 8,
        backgroundColor: colors.surfaceHigh,
        borderRadius: 4,
        overflow: 'hidden',
    },
    progressBarFill: { height: '100%', borderRadius: 4 },
    sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.md },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg },
    gridBox: {
        flex: 1,
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        padding: spacing.md,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: 'center',
    },
    gridIcon: { marginBottom: 8 },
    gridValue: { fontSize: 24, fontWeight: '700', color: colors.textPrimary, marginBottom: 2 },
    gridLabel: { fontSize: 12, color: colors.textMuted, fontWeight: '500' },
    listsContainer: { gap: spacing.md },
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
    listTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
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
    wordFront: { fontSize: 15, fontWeight: '600', color: colors.textPrimary, flex: 1 },
    wordBack: { fontSize: 14, fontWeight: '500', flex: 1, textAlign: 'right' },
});
