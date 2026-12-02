import React, { useContext, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Modal,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { apiClient } from '../api/client';
import { AuthContext } from '../context/AuthContext';
import { showAlert } from '../utils/alert';
import { colors, radius, spacing, typography } from '../theme';

interface LoginModalProps {
    visible: boolean;
    onClose: () => void;
}

export default function LoginModal({ visible, onClose }: LoginModalProps) {
    const [isLogin, setIsLogin] = useState(true);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const { login } = useContext(AuthContext);

    const passwordRef = useRef<TextInput>(null);
    const scaleAnim = useRef(new Animated.Value(0.9)).current;
    const fadeAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (visible) {
            Animated.parallel([
                Animated.spring(scaleAnim, { toValue: 1, friction: 6, tension: 45, useNativeDriver: true }),
                Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: true }),
            ]).start();
        } else {
            scaleAnim.setValue(0.9);
            fadeAnim.setValue(0);
        }
    }, [visible]);

    const resetForm = () => {
        setUsername('');
        setPassword('');
    };

    const handleSubmit = async () => {
        const trimmedUser = username.trim();
        if (!trimmedUser || !password) {
            showAlert('Hata', 'Lütfen kullanıcı adı ve şifre giriniz.');
            return;
        }
        if (!isLogin && trimmedUser.length < 3) {
            showAlert('Hata', 'Kullanıcı adı en az 3 karakter olmalıdır.');
            return;
        }
        if (!isLogin && password.length < 6) {
            showAlert('Hata', 'Şifre en az 6 karakter olmalıdır.');
            return;
        }

        setLoading(true);
        try {
            const endpoint = isLogin ? '/auth/login' : '/auth/register';
            const response = await apiClient.post(endpoint, { username: trimmedUser, password });
            await login(response.data);
            resetForm();
            showAlert('Başarılı', isLogin ? 'Giriş yapıldı.' : 'Kayıt başarılı, giriş yapıldı.');
            onClose();
        } catch (error: any) {
            const detail = error.response?.data?.detail;
            const message = Array.isArray(detail)
                ? detail.map((d: any) => d.msg).join(' ')
                : typeof detail === 'string'
                ? detail
                : 'Giriş/kayıt sırasında bir hata oluştu.';
            showAlert('Hata', message);
        } finally {
            setLoading(false);
        }
    };

    const handleClose = () => {
        resetForm();
        setIsLogin(true);
        onClose();
    };

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
            <Pressable style={s.overlay} onPress={handleClose}>
                <Pressable onPress={(e) => e.stopPropagation()} style={s.cardWrapper}>
                    <Animated.View style={[s.card, { opacity: fadeAnim, transform: [{ scale: scaleAnim }] }]}>
                        <View style={s.brand}>
                            <Text style={s.brandName}>LinguScan</Text>
                        </View>

                        <Text style={s.title}>{isLogin ? 'Hoş Geldin' : 'Hesap Oluştur'}</Text>
                        <Text style={s.subtitle}>
                            {isLogin ? 'Öğrenmeye devam etmek için giriş yap' : 'Ücretsiz başla, kelimelerini kaydet'}
                        </Text>

                        <TextInput
                            style={s.input}
                            placeholder="Kullanıcı Adı (en az 3 karakter)"
                            placeholderTextColor={colors.textMuted}
                            value={username}
                            onChangeText={setUsername}
                            autoCapitalize="none"
                            autoCorrect={false}
                            returnKeyType="next"
                            onSubmitEditing={() => passwordRef.current?.focus()}
                            accessibilityLabel="Kullanıcı Adı"
                        />
                        <TextInput
                            ref={passwordRef}
                            style={s.input}
                            placeholder={isLogin ? 'Şifre' : 'Şifre (en az 6 karakter)'}
                            placeholderTextColor={colors.textMuted}
                            value={password}
                            onChangeText={setPassword}
                            secureTextEntry
                            returnKeyType="done"
                            onSubmitEditing={handleSubmit}
                            accessibilityLabel="Şifre"
                        />

                        <TouchableOpacity
                            style={s.submitBtn}
                            onPress={handleSubmit}
                            disabled={loading}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                        >
                            {loading ? (
                                <ActivityIndicator color={colors.bg} />
                            ) : (
                                <Text style={s.submitBtnText}>{isLogin ? 'Giriş Yap' : 'Kayıt Ol'}</Text>
                            )}
                        </TouchableOpacity>

                        <TouchableOpacity style={s.switchBtn} onPress={() => setIsLogin((prev) => !prev)}>
                            <Text style={s.switchBtnText}>
                                {isLogin ? 'Hesabın yok mu? ' : 'Zaten hesabın var mı? '}
                                <Text style={s.switchBtnHighlight}>{isLogin ? 'Kayıt Ol' : 'Giriş Yap'}</Text>
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={s.closeBtn} onPress={handleClose}>
                            <Text style={s.closeBtnText}>Vazgeç</Text>
                        </TouchableOpacity>
                    </Animated.View>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

const s = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.8)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: spacing.lg,
    },
    cardWrapper: { width: '100%', maxWidth: 380 },
    card: {
        width: '100%',
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        padding: spacing.xl,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: colors.border,
    },
    brand: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
    brandName: { fontSize: 18, fontWeight: '800', color: colors.textPrimary },
    title: { ...typography.h2, textAlign: 'center', marginBottom: 6 },
    subtitle: { ...typography.body, color: colors.textMuted, textAlign: 'center', marginBottom: spacing.lg },
    input: {
        width: '100%',
        backgroundColor: colors.surfaceHigh,
        color: colors.textPrimary,
        padding: 14,
        borderRadius: radius.md,
        marginBottom: 12,
        fontSize: 15,
        borderWidth: 1,
        borderColor: colors.border,
    },
    submitBtn: {
        width: '100%',
        backgroundColor: colors.primary,
        padding: 14,
        borderRadius: radius.md,
        alignItems: 'center',
        marginTop: 4,
    },
    submitBtnText: { color: colors.bg, fontWeight: '700', fontSize: 16 },
    switchBtn: { marginTop: 20 },
    switchBtnText: { color: colors.textMuted, fontSize: 14 },
    switchBtnHighlight: { color: colors.primary, fontWeight: '700' },
    closeBtn: { marginTop: 16 },
    closeBtnText: { color: colors.textMuted, fontSize: 13 },
});
