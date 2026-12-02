import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BarChart2, Brain, Clock, Layers, Library, Target } from 'lucide-react-native';

import { apiClient } from '../api/client';
import { colors, radius, spacing, typography } from '../theme';
import { RootStackParamList } from '../types/navigation';
import { showAlert } from '../utils/alert';

type NavProp = NativeStackNavigationProp<RootStackParamList, 'QuizMode'>;
type RoutePropType = RouteProp<RootStackParamList, 'QuizMode'>;

const QUIZ_MODES = [
    {
        type: 'recall' as const,
        Icon: Brain,
        title: 'Recall Quiz',
        desc: 'İngilizce kelimeyi görürsün, Türkçe anlamını hatırlamaya çalışırsın. Cevabı açar ve SRS zorluğunu seçersin.',
        color: colors.secondary,
        badge: 'Aktif Tekrar',
    },
    {
        type: 'multiple_choice' as const,
        Icon: Target,
        title: 'Çoktan Seçmeli',
        desc: 'İngilizce kelimeyi görürsün, 4 Türkçe seçenek arasından doğrusunu seçersin.',
        color: colors.primary,
        badge: 'Hızlı Öğren',
    },
];

export default function QuizModeScreen() {
    const navigation = useNavigation<NavProp>();
    const route = useRoute<RoutePropType>();
    const { deckId, deckName } = route.params;
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const [loading, setLoading] = useState<string | null>(null);
    const [onlyDue, setOnlyDue] = useState(false);
    const [dueCount, setDueCount] = useState<number | null>(null);
    const [totalCount, setTotalCount] = useState<number | null>(null);

    useEffect(() => {
        let mounted = true;
        const loadDeckCounts = async () => {
            try {
                const resp = await apiClient.get(`/decks/${deckId}`);
                if (!mounted) return;
                const total = resp.data?.cards?.length ?? 0;
                const due = resp.data?.due_count ?? total;
                setTotalCount(total);
                setDueCount(due);
                if (due > 0 && due < total) {
                    setOnlyDue(true);
                }
            } catch {
                // Keep defaults
            }
        };
        void loadDeckCounts();
        return () => {
            mounted = false;
        };
    }, [deckId]);

    const startQuiz = async (quizType: 'recall' | 'multiple_choice') => {
        if (loading) return;
        setLoading(quizType);
        try {
            const resp = await apiClient.post('/quiz/session/start', {
                deck_id: deckId,
                quiz_type: quizType,
                only_due: onlyDue,
            });
            const { session_id, cards } = resp.data;
            navigation.navigate('Quiz', {
                deckId,
                sessionId: session_id,
                quizType,
                cards,
            });
        } catch (err: any) {
            const detail = err?.response?.data?.detail || 'Quiz başlatılamadı. Destede en az bir kart olduğundan emin olun.';
            showAlert('Quiz Başlatılamadı', detail);
        } finally {
            setLoading(null);
        }
    };

    return (
        <ScrollView contentContainerStyle={s.container} showsVerticalScrollIndicator={false}>
            {/* Header */}
            <View style={s.header}>
                <View style={s.deckBadge}>
                    <Library size={16} color={colors.primary} />
                    <Text style={s.deckBadgeText}>{deckName}</Text>
                </View>
                <Text style={s.title}>Quiz Modu Seç</Text>
                <Text style={s.subtitle}>Sana en uygun öğrenme modunu seç</Text>
            </View>

            {/* SRS Due Cards Toggle */}
            <View style={s.scopeRow}>
                <TouchableOpacity
                    style={[s.scopeChip, onlyDue && s.scopeChipActive]}
                    onPress={() => setOnlyDue(true)}
                    disabled={dueCount === 0}
                    activeOpacity={0.8}
                >
                    <Clock size={15} color={onlyDue ? colors.bg : colors.textSecondary} />
                    <Text style={[s.scopeChipText, onlyDue && s.scopeChipTextActive]}>
                        Tekrar Zamanı Gelenler{dueCount !== null ? ` (${dueCount})` : ''}
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[s.scopeChip, !onlyDue && s.scopeChipActive]}
                    onPress={() => setOnlyDue(false)}
                    activeOpacity={0.8}
                >
                    <Layers size={15} color={!onlyDue ? colors.bg : colors.textSecondary} />
                    <Text style={[s.scopeChipText, !onlyDue && s.scopeChipTextActive]}>
                        Tüm Deste{totalCount !== null ? ` (${totalCount})` : ''}
                    </Text>
                </TouchableOpacity>
            </View>

            {/* Mode Cards */}
            <View style={s.modesContainer}>
                {QUIZ_MODES.map((mode) => {
                    const isLoading = loading === mode.type;
                    return (
                        <TouchableOpacity
                            key={mode.type}
                            style={[s.modeCard, { borderColor: `${mode.color}45` }]}
                            onPress={() => startQuiz(mode.type)}
                            disabled={!!loading}
                            activeOpacity={0.82}
                            accessibilityRole="button"
                        >
                            <View
                                style={[
                                    s.iconBox,
                                    {
                                        width: isMobile ? 56 : 72,
                                        height: isMobile ? 56 : 72,
                                        backgroundColor: `${mode.color}1F`,
                                    },
                                ]}
                            >
                                <mode.Icon size={isMobile ? 28 : 34} color={mode.color} />
                            </View>

                            <View style={s.modeBody}>
                                <View style={s.modeTitleRow}>
                                    <Text style={s.modeTitle}>{mode.title}</Text>
                                    <View style={[s.modeBadge, { backgroundColor: `${mode.color}22` }]}>
                                        <Text style={[s.modeBadgeText, { color: mode.color }]}>{mode.badge}</Text>
                                    </View>
                                </View>

                                <Text style={s.modeDesc}>{mode.desc}</Text>

                                <View style={[s.startChip, { backgroundColor: mode.color }]}>
                                    {isLoading ? (
                                        <ActivityIndicator size="small" color={colors.bg} />
                                    ) : (
                                        <Text style={s.startChipText}>Başla →</Text>
                                    )}
                                </View>
                            </View>
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* Dashboard CTA */}
            <TouchableOpacity
                style={s.dashBtn}
                onPress={() => navigation.navigate('Stats')}
                activeOpacity={0.8}
            >
                <BarChart2 size={18} color={colors.textSecondary} />
                <Text style={s.dashBtnText}>İlerleme ve İstatistikler</Text>
            </TouchableOpacity>
        </ScrollView>
    );
}

const s = StyleSheet.create({
    container: {
        flexGrow: 1,
        backgroundColor: colors.bg,
        padding: spacing.lg,
        paddingBottom: 48,
        maxWidth: 760,
        width: '100%',
        alignSelf: 'center',
    },
    header: {
        alignItems: 'center',
        marginBottom: spacing.lg,
        marginTop: spacing.sm,
    },
    deckBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: colors.primaryDim,
        borderRadius: radius.full,
        paddingVertical: 6,
        paddingHorizontal: 16,
        marginBottom: 14,
    },
    deckBadgeText: {
        ...typography.caption,
        color: colors.primary,
        fontWeight: '700',
    },
    title: { ...typography.h1, textAlign: 'center', marginBottom: 6 },
    subtitle: {
        ...typography.body,
        color: colors.textMuted,
        textAlign: 'center',
    },
    scopeRow: {
        flexDirection: 'row',
        justifyContent: 'center',
        flexWrap: 'wrap',
        gap: 10,
        marginBottom: spacing.lg,
    },
    scopeChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 9,
        paddingHorizontal: 14,
        borderRadius: radius.full,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
    },
    scopeChipActive: {
        backgroundColor: colors.primary,
        borderColor: colors.primary,
    },
    scopeChipText: {
        fontSize: 13,
        fontWeight: '600',
        color: colors.textSecondary,
    },
    scopeChipTextActive: {
        color: colors.bg,
        fontWeight: '700',
    },
    modesContainer: {
        gap: 16,
        marginBottom: spacing.lg,
    },
    modeCard: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 16,
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        padding: spacing.lg,
        borderWidth: 1.5,
    },
    iconBox: {
        borderRadius: radius.lg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modeBody: {
        flex: 1,
    },
    modeTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 10,
        marginBottom: 8,
    },
    modeTitle: {
        fontSize: 18,
        fontWeight: '700',
        color: colors.textPrimary,
    },
    modeBadge: {
        borderRadius: radius.full,
        paddingVertical: 3,
        paddingHorizontal: 10,
    },
    modeBadgeText: {
        fontSize: 11,
        fontWeight: '700',
        letterSpacing: 0.4,
    },
    modeDesc: {
        fontSize: 14,
        color: colors.textMuted,
        lineHeight: 21,
        marginBottom: 14,
    },
    startChip: {
        alignSelf: 'flex-start',
        borderRadius: radius.full,
        paddingVertical: 9,
        paddingHorizontal: 20,
        minWidth: 96,
        alignItems: 'center',
    },
    startChipText: {
        color: colors.bg,
        fontWeight: '700',
        fontSize: 14,
    },
    dashBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 12,
        paddingHorizontal: 24,
        borderRadius: radius.full,
        borderWidth: 1.5,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        alignSelf: 'center',
    },
    dashBtnText: {
        ...typography.bodyBold,
        color: colors.textSecondary,
    },
});
