import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Eye, Volume2 } from 'lucide-react-native';

import { apiClient } from '../api/client';
import { colors, radius, spacing, typography } from '../theme';
import { RootStackParamList } from '../types/navigation';
import { showAlert } from '../utils/alert';
import { speakText } from '../utils/speech';

type NavProp = NativeStackNavigationProp<RootStackParamList, 'Quiz'>;
type RoutePropType = RouteProp<RootStackParamList, 'Quiz'>;

const RATINGS = [
    { label: 'Tekrar', value: 'again', color: colors.danger },
    { label: 'Zor', value: 'mid', color: colors.warning },
    { label: 'İyi', value: 'good', color: colors.success },
    { label: 'Kolay', value: 'easy', color: colors.secondary },
] as const;

export default function QuizScreen() {
    const navigation = useNavigation<NavProp>();
    const route = useRoute<RoutePropType>();
    const { sessionId, quizType, cards } = route.params;
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const [shuffledCards] = useState(() => {
        const arr = [...cards];
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    });

    const [currentIndex, setCurrentIndex] = useState(0);
    const [showAnswer, setShowAnswer] = useState(false);
    const [selectedOption, setSelectedOption] = useState<number | null>(null);
    const [answered, setAnswered] = useState(false);
    const [loading, setLoading] = useState(false);

    const cardOpacity = useRef(new Animated.Value(1)).current;
    const autoAdvanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const advancingRef = useRef(false);

    const currentCard = shuffledCards[currentIndex];
    const progressPct = shuffledCards.length > 0 ? ((currentIndex + 1) / shuffledCards.length) * 100 : 0;

    useEffect(() => {
        return () => {
            if (autoAdvanceTimer.current) {
                clearTimeout(autoAdvanceTimer.current);
            }
        };
    }, []);

    const clearPendingTimer = () => {
        if (autoAdvanceTimer.current) {
            clearTimeout(autoAdvanceTimer.current);
            autoAdvanceTimer.current = null;
        }
    };

    const animateCardIn = () => {
        cardOpacity.setValue(0.35);
        Animated.timing(cardOpacity, {
            toValue: 1,
            duration: 220,
            useNativeDriver: true,
        }).start();
    };

    const moveNext = async () => {
        if (advancingRef.current) return;
        advancingRef.current = true;
        clearPendingTimer();

        if (currentIndex + 1 < shuffledCards.length) {
            setShowAnswer(false);
            setSelectedOption(null);
            setAnswered(false);
            setCurrentIndex((prev) => prev + 1);
            animateCardIn();
            advancingRef.current = false;
        } else {
            setLoading(true);
            try {
                const resp = await apiClient.post(`/quiz/session/${sessionId}/finish`);
                navigation.replace('QuizResult', { result: resp.data });
            } catch {
                showAlert('Hata', 'Oturum tamamlanamadı.');
                navigation.goBack();
            } finally {
                setLoading(false);
                advancingRef.current = false;
            }
        }
    };

    const submitReview = async (cardId: number, rating: string, isCorrect: boolean, autoMove: boolean) => {
        setLoading(true);
        try {
            await apiClient.post(`/quiz/session/${sessionId}/review/${cardId}`, {
                rating,
                is_correct: isCorrect,
            });
            if (autoMove) {
                await moveNext();
            }
        } catch (err: any) {
            showAlert('Hata', err?.response?.data?.detail || 'Cevap kaydedilemedi.');
        } finally {
            setLoading(false);
        }
    };

    const handleOptionSelect = async (index: number) => {
        if (answered || loading || !currentCard) return;
        setSelectedOption(index);
        setAnswered(true);

        const isCorrect = index === currentCard.correct_index;
        const rating = isCorrect ? 'good' : 'again';

        // Submit immediately once, then auto-advance after 1.3s unless user clicks "Sonraki" first
        await submitReview(currentCard.card_id, rating, isCorrect, false);

        clearPendingTimer();
        autoAdvanceTimer.current = setTimeout(() => {
            void moveNext();
        }, 1300);
    };

    if (!currentCard) {
        return (
            <View style={s.center}>
                <ActivityIndicator size="large" color={colors.primary} />
            </View>
        );
    }

    const wordToSpeak = quizType === 'recall' ? currentCard.prompt : currentCard.question;

    return (
        <ScrollView
            contentContainerStyle={[s.container, isMobile && s.containerMobile]}
            showsVerticalScrollIndicator={false}
        >
            {/* Progress Header */}
            <View style={s.progressHeader}>
                <View style={s.progressTrack}>
                    <View style={[s.progressFill, { width: `${progressPct}%` }]} />
                </View>
                <Text style={s.progressText}>
                    {currentIndex + 1} / {shuffledCards.length}
                </Text>
            </View>

            {/* Flashcard */}
            <Animated.View style={[s.flashcard, { opacity: cardOpacity, padding: isMobile ? spacing.lg : spacing.xl }]}>
                <View style={s.cardTopRow}>
                    <Text style={s.modeLabel}>İNGİLİZCE → TÜRKÇE</Text>
                    <TouchableOpacity
                        style={s.speakBtn}
                        onPress={() => void speakText(wordToSpeak, 'en')}
                        accessibilityLabel="Kelimeyi seslendir"
                    >
                        <Volume2 size={18} color={colors.primary} />
                    </TouchableOpacity>
                </View>

                <Text style={[s.frontText, { fontSize: isMobile ? 24 : 30 }]}>{wordToSpeak}</Text>

                {quizType === 'recall' && showAnswer && (
                    <View style={s.answerBox}>
                        <View style={s.divider} />
                        <Text style={s.answerText}>{currentCard.answer}</Text>
                    </View>
                )}
            </Animated.View>

            {/* Recall Controls */}
            {quizType === 'recall' ? (
                !showAnswer ? (
                    <TouchableOpacity
                        style={s.primaryBtn}
                        onPress={() => setShowAnswer(true)}
                        activeOpacity={0.85}
                    >
                        <Eye size={18} color={colors.bg} />
                        <Text style={s.primaryBtnText}>Cevabı Göster</Text>
                    </TouchableOpacity>
                ) : (
                    <View style={s.ratingContainer}>
                        <Text style={s.ratingLabel}>Ne kadar iyi hatırladın?</Text>
                        <View style={s.ratingButtons}>
                            {RATINGS.map((r) => (
                                <TouchableOpacity
                                    key={r.value}
                                    style={[
                                        s.rateBtn,
                                        {
                                            width: isMobile ? '48%' : undefined,
                                            flex: isMobile ? undefined : 1,
                                            borderColor: `${r.color}70`,
                                            backgroundColor: `${r.color}20`,
                                        },
                                    ]}
                                    onPress={() =>
                                        !loading &&
                                        void submitReview(currentCard.card_id, r.value, r.value !== 'again', true)
                                    }
                                    disabled={loading}
                                    activeOpacity={0.8}
                                >
                                    <Text style={[s.rateBtnText, { color: r.color }]}>{r.label}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View>
                )
            ) : (
                /* Multiple Choice Controls */
                <>
                    <View style={s.optionsContainer}>
                        {currentCard.options.map((option: string, index: number) => {
                            let bg = colors.surface;
                            let borderC = colors.border;
                            let textC = colors.textPrimary;

                            if (answered) {
                                if (index === currentCard.correct_index) {
                                    bg = colors.successDim;
                                    borderC = colors.success;
                                    textC = colors.success;
                                } else if (index === selectedOption) {
                                    bg = colors.dangerDim;
                                    borderC = colors.danger;
                                    textC = colors.danger;
                                }
                            }

                            return (
                                <TouchableOpacity
                                    key={`${currentCard.card_id}-${index}`}
                                    style={[
                                        s.optionBtn,
                                        {
                                            backgroundColor: bg,
                                            borderColor: borderC,
                                            padding: isMobile ? 14 : 16,
                                        },
                                    ]}
                                    onPress={() => void handleOptionSelect(index)}
                                    disabled={answered || loading}
                                    activeOpacity={0.8}
                                >
                                    <View style={s.optionContent}>
                                        <View
                                            style={[
                                                s.optionLetter,
                                                { backgroundColor: `${borderC}28`, borderColor: borderC },
                                            ]}
                                        >
                                            <Text style={[s.optionLetterText, { color: textC }]}>
                                                {String.fromCharCode(65 + index)}
                                            </Text>
                                        </View>
                                        <Text style={[s.optionText, { color: textC, fontSize: isMobile ? 14 : 15 }]}>
                                            {option}
                                        </Text>
                                    </View>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {answered && (
                        <TouchableOpacity
                            style={[s.primaryBtn, { marginTop: 14 }]}
                            onPress={() => void moveNext()}
                            disabled={loading}
                            activeOpacity={0.85}
                        >
                            <Text style={s.primaryBtnText}>
                                {currentIndex + 1 < shuffledCards.length ? 'Sonraki →' : 'Bitir'}
                            </Text>
                        </TouchableOpacity>
                    )}
                </>
            )}

            {loading && <ActivityIndicator style={{ marginTop: 16 }} color={colors.primary} />}
        </ScrollView>
    );
}

const s = StyleSheet.create({
    center: {
        flex: 1,
        backgroundColor: colors.bg,
        justifyContent: 'center',
        alignItems: 'center',
    },
    container: {
        flexGrow: 1,
        padding: spacing.lg,
        backgroundColor: colors.bg,
        paddingBottom: 40,
        maxWidth: 720,
        width: '100%',
        alignSelf: 'center',
    },
    containerMobile: {
        padding: spacing.md,
    },
    progressHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: spacing.lg,
    },
    progressTrack: {
        flex: 1,
        height: 8,
        backgroundColor: colors.surfaceHigh,
        borderRadius: radius.full,
        overflow: 'hidden',
    },
    progressFill: {
        height: 8,
        backgroundColor: colors.primary,
        borderRadius: radius.full,
    },
    progressText: {
        ...typography.caption,
        color: colors.textMuted,
        minWidth: 48,
        textAlign: 'right',
    },
    flashcard: {
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        alignItems: 'center',
        marginBottom: spacing.lg,
        borderWidth: 1.5,
        borderColor: colors.border,
        minHeight: 170,
        justifyContent: 'center',
    },
    cardTopRow: {
        width: '100%',
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
    },
    modeLabel: {
        ...typography.label,
    },
    speakBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: colors.primaryDim,
        justifyContent: 'center',
        alignItems: 'center',
    },
    frontText: {
        fontWeight: '800',
        color: colors.textPrimary,
        textAlign: 'center',
        lineHeight: 36,
    },
    answerBox: {
        width: '100%',
        alignItems: 'center',
        marginTop: 14,
    },
    divider: {
        width: '60%',
        height: 1,
        backgroundColor: colors.border,
        marginVertical: 14,
    },
    answerText: {
        fontSize: 22,
        fontWeight: '700',
        color: colors.success,
        textAlign: 'center',
    },
    primaryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: colors.primary,
        paddingVertical: 16,
        width: '100%',
        borderRadius: radius.lg,
    },
    primaryBtnText: {
        color: colors.bg,
        fontSize: 16,
        fontWeight: '700',
    },
    ratingContainer: {
        width: '100%',
        alignItems: 'center',
    },
    ratingLabel: {
        ...typography.caption,
        color: colors.textMuted,
        marginBottom: 12,
    },
    ratingButtons: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        width: '100%',
        gap: 8,
        justifyContent: 'space-between',
    },
    rateBtn: {
        paddingVertical: 14,
        borderRadius: radius.md,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rateBtnText: {
        fontWeight: '700',
        fontSize: 14,
    },
    optionsContainer: {
        width: '100%',
        gap: 10,
    },
    optionBtn: {
        borderRadius: radius.md,
        borderWidth: 1.5,
    },
    optionContent: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    optionLetter: {
        width: 32,
        height: 32,
        borderRadius: radius.sm,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
    },
    optionLetterText: {
        fontSize: 13,
        fontWeight: '700',
    },
    optionText: {
        fontWeight: '600',
        flex: 1,
    },
});
