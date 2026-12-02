import React from 'react';
import {
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AlertCircle, CheckCircle, Library, ThumbsUp, Trophy, XCircle, Zap } from 'lucide-react-native';

import { colors, radius, spacing, typography } from '../theme';
import { RootStackParamList } from '../types/navigation';

type NavProp = NativeStackNavigationProp<RootStackParamList, 'QuizResult'>;
type RoutePropType = RouteProp<RootStackParamList, 'QuizResult'>;

export default function QuizResultScreen() {
    const navigation = useNavigation<NavProp>();
    const route = useRoute<RoutePropType>();
    const { result } = route.params;
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const accuracy: number = result.accuracy ?? 0;
    const isExcellent = accuracy >= 80;
    const isGood = accuracy >= 50;
    const rateColor = isExcellent ? colors.success : isGood ? colors.warning : colors.danger;
    const HeroIcon = isExcellent ? Trophy : isGood ? ThumbsUp : Zap;
    const message = isExcellent
        ? 'Mükemmel! Harika iş çıkardın!'
        : isGood
        ? 'İyi gidiyor, devam et!'
        : 'Pes etme, düzenli tekrar seni geliştirir!';

    const statItems = [
        { label: 'Toplam', value: result.total_cards, color: colors.textSecondary, Icon: Library },
        { label: 'Doğru', value: result.correct_answers, color: colors.success, Icon: CheckCircle },
        { label: 'Yanlış', value: result.wrong_answers, color: colors.danger, Icon: XCircle },
    ];

    return (
        <ScrollView contentContainerStyle={s.container} showsVerticalScrollIndicator={false}>
            {/* Hero */}
            <View style={s.hero}>
                <View style={s.iconCircle}>
                    <HeroIcon size={44} color={rateColor} />
                </View>
                <Text style={s.heroTitle}>Quiz Tamamlandı!</Text>
                <Text style={s.heroMessage}>{message}</Text>
            </View>

            {/* Accuracy Card */}
            <View style={[s.accuracyCard, { borderColor: `${rateColor}45` }]}>
                <Text style={s.accuracyLabel}>BAŞARI ORANI</Text>
                <Text style={[s.accuracyValue, { color: rateColor, fontSize: isMobile ? 46 : 60 }]}>
                    %{accuracy.toFixed(1)}
                </Text>
                <View style={s.miniTrack}>
                    <View
                        style={[
                            s.miniFill,
                            { width: `${Math.min(accuracy, 100)}%`, backgroundColor: rateColor },
                        ]}
                    />
                </View>
            </View>

            {/* Stats Row */}
            <View style={s.statsRow}>
                {statItems.map((item) => (
                    <View key={item.label} style={[s.statBox, { borderColor: `${item.color}30` }]}>
                        <item.Icon size={22} color={item.color} />
                        <Text style={[s.statValue, { color: item.color }]}>{item.value}</Text>
                        <Text style={s.statLabel}>{item.label}</Text>
                    </View>
                ))}
            </View>

            {/* Hardest Cards */}
            {result.hardest_cards?.length > 0 && (
                <View style={s.section}>
                    <View style={s.sectionHeader}>
                        <AlertCircle size={18} color={colors.danger} />
                        <Text style={s.sectionTitle}>En Zor Kartlar</Text>
                    </View>
                    {result.hardest_cards.map((c: any) => (
                        <View key={c.id} style={[s.wordRow, { borderLeftColor: colors.danger }]}>
                            <Text style={s.wordFront}>{c.front}</Text>
                            <Text style={[s.wordBack, { color: colors.danger }]}>{c.back}</Text>
                        </View>
                    ))}
                </View>
            )}

            {/* Easiest Cards */}
            {result.easiest_cards?.length > 0 && (
                <View style={s.section}>
                    <View style={s.sectionHeader}>
                        <CheckCircle size={18} color={colors.success} />
                        <Text style={s.sectionTitle}>En İyi Bilinen Kartlar</Text>
                    </View>
                    {result.easiest_cards.map((c: any) => (
                        <View key={c.id} style={[s.wordRow, { borderLeftColor: colors.success }]}>
                            <Text style={s.wordFront}>{c.front}</Text>
                            <Text style={[s.wordBack, { color: colors.success }]}>{c.back}</Text>
                        </View>
                    ))}
                </View>
            )}

            {/* CTA */}
            <TouchableOpacity
                style={s.btn}
                onPress={() => navigation.navigate('Decks')}
                activeOpacity={0.85}
            >
                <Library size={20} color={colors.bg} />
                <Text style={s.btnText}>Destelerime Dön</Text>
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
        maxWidth: 720,
        width: '100%',
        alignSelf: 'center',
    },
    hero: {
        alignItems: 'center',
        marginBottom: spacing.lg,
        paddingTop: spacing.sm,
    },
    iconCircle: {
        width: 80,
        height: 80,
        borderRadius: 40,
        backgroundColor: colors.surface,
        borderWidth: 1.5,
        borderColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
    },
    heroTitle: { ...typography.h1, textAlign: 'center', marginBottom: 6 },
    heroMessage: {
        ...typography.body,
        color: colors.textSecondary,
        textAlign: 'center',
    },
    accuracyCard: {
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        padding: spacing.xl,
        alignItems: 'center',
        marginBottom: spacing.lg,
        borderWidth: 1.5,
    },
    accuracyLabel: { ...typography.label, marginBottom: 8 },
    accuracyValue: {
        fontWeight: '800',
        marginBottom: 16,
    },
    miniTrack: {
        width: '85%',
        height: 8,
        backgroundColor: colors.surfaceHigh,
        borderRadius: radius.full,
        overflow: 'hidden',
    },
    miniFill: {
        height: 8,
        borderRadius: radius.full,
    },
    statsRow: {
        flexDirection: 'row',
        gap: 10,
        marginBottom: spacing.lg,
    },
    statBox: {
        flex: 1,
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        padding: 16,
        borderWidth: 1.5,
        gap: 4,
    },
    statValue: { fontSize: 24, fontWeight: '800' },
    statLabel: { ...typography.caption },
    section: { marginBottom: spacing.md },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginBottom: 10,
    },
    sectionTitle: { ...typography.h3 },
    wordRow: {
        backgroundColor: colors.surface,
        borderRadius: radius.md,
        padding: 14,
        marginBottom: 8,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderLeftWidth: 3,
        borderWidth: 1,
        borderColor: colors.border,
    },
    wordFront: { ...typography.bodyBold, flex: 1 },
    wordBack: { ...typography.body, flex: 1, textAlign: 'right' },
    btn: {
        marginTop: spacing.md,
        backgroundColor: colors.primary,
        borderRadius: radius.lg,
        paddingVertical: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    btnText: { color: colors.bg, fontWeight: '700', fontSize: 16 },
});
