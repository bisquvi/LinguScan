import React, { useContext, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    useWindowDimensions,
    View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ChevronRight, KeyRound, Library, LogOut, PenTool } from 'lucide-react-native';

import { apiClient } from '../api/client';
import { AuthContext } from '../context/AuthContext';
import { colors, radius, spacing, typography } from '../theme';
import { RootStackParamList } from '../types/navigation';
import { confirmAction, showAlert } from '../utils/alert';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'ProfileDetails'>;

export default function ProfileDetailsScreen() {
    const { user, login, logout } = useContext(AuthContext);
    const navigation = useNavigation<NavigationProp>();
    const { width } = useWindowDimensions();
    const isMobile = width < 768;

    const [newUsername, setNewUsername] = useState(user?.username || '');
    const [updating, setUpdating] = useState(false);

    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [changingPassword, setChangingPassword] = useState(false);

    const [deleting, setDeleting] = useState(false);

    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(16)).current;

    useEffect(() => {
        Animated.parallel([
            Animated.timing(fadeAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
            Animated.timing(slideAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
        ]).start();
    }, []);

    if (!user) {
        return (
            <View style={s.center}>
                <Text style={{ color: colors.danger, fontSize: 16 }}>Lütfen önce giriş yapın.</Text>
            </View>
        );
    }

    const handleUpdateUsername = async () => {
        const trimmed = newUsername.trim();
        if (trimmed.length < 3) {
            showAlert('Hata', 'Kullanıcı adı en az 3 karakter olmalıdır.');
            return;
        }
        if (trimmed === user.username) {
            showAlert('Bilgi', 'Kullanıcı adı zaten aynı.');
            return;
        }
        setUpdating(true);
        try {
            await apiClient.put('/auth/me', { username: trimmed });
            await login({ ...user, username: trimmed });
            showAlert('Başarılı', 'Kullanıcı adı güncellendi.');
        } catch (error: any) {
            showAlert('Hata', error.response?.data?.detail || 'Kullanıcı adı güncellenemedi.');
        } finally {
            setUpdating(false);
        }
    };

    const handleChangePassword = async () => {
        if (!currentPassword || newPassword.length < 6) {
            showAlert('Hata', 'Mevcut parolanızı girin ve yeni parolanın en az 6 karakter olduğundan emin olun.');
            return;
        }
        setChangingPassword(true);
        try {
            await apiClient.put('/auth/password', {
                current_password: currentPassword,
                new_password: newPassword,
            });
            setCurrentPassword('');
            setNewPassword('');
            showAlert('Başarılı', 'Parolanız güncellendi.');
        } catch (error: any) {
            showAlert('Hata', error.response?.data?.detail || 'Parola güncellenemedi.');
        } finally {
            setChangingPassword(false);
        }
    };

    const handleLogoutAll = () => {
        confirmAction(
            'Tüm Cihazlardan Çıkış',
            'Açık olan tüm oturumlarınız sonlandırılacak. Devam edilsin mi?',
            async () => {
                try {
                    await apiClient.post('/auth/logout-all');
                } catch {
                    // Clear local session regardless
                }
                await logout();
            },
            'Çıkış Yap'
        );
    };

    const handleDeleteAccount = () => {
        confirmAction(
            'Hesabı Sil',
            'Hesabınızı, destelerinizi ve tüm öğrenme geçmişinizi kalıcı olarak silmek istediğinize emin misiniz?',
            async () => {
                setDeleting(true);
                try {
                    await apiClient.delete('/auth/me');
                    await logout();
                    showAlert('Başarılı', 'Hesabınız ve tüm verileriniz silindi.');
                } catch {
                    showAlert('Hata', 'Hesap silinirken bir sorun oluştu.');
                    setDeleting(false);
                }
            },
            'Evet, Sil'
        );
    };

    const NAV_ITEMS = [
        {
            icon: <Library size={20} color={colors.textPrimary} />,
            title: 'Kelime Desteleri',
            desc: 'Tüm kelime destelerini görüntüle',
            screen: 'Decks' as const,
        },
        {
            icon: <PenTool size={20} color={colors.textPrimary} />,
            title: 'Cümle Desteleri',
            desc: 'Cümle destelerini görüntüle',
            screen: 'SentenceDecks' as const,
        },
    ];

    return (
        <ScrollView
            style={s.container}
            contentContainerStyle={[s.content, isMobile && s.contentMobile]}
            showsVerticalScrollIndicator={false}
        >
            <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
                {/* Avatar card */}
                <View style={[s.avatarCard, { padding: isMobile ? spacing.lg : spacing.xl }]}>
                    <View style={s.avatar}>
                        <Text style={s.avatarText}>{user.username.charAt(0).toUpperCase()}</Text>
                    </View>
                    <Text style={s.avatarName}>{user.username}</Text>
                    <Text style={s.avatarSub}>Öğrenci hesabı</Text>
                </View>

                {/* Username section */}
                <View style={s.section}>
                    <Text style={s.sectionLabel}>KULLANICI ADI</Text>
                    <View style={s.inputRow}>
                        <TextInput
                            style={s.input}
                            value={newUsername}
                            onChangeText={setNewUsername}
                            placeholder="Yeni kullanıcı adı"
                            placeholderTextColor={colors.textMuted}
                            autoCapitalize="none"
                            autoCorrect={false}
                        />
                        <TouchableOpacity style={s.updateBtn} onPress={() => void handleUpdateUsername()} disabled={updating}>
                            {updating ? (
                                <ActivityIndicator size="small" color={colors.bg} />
                            ) : (
                                <Text style={s.updateBtnTxt}>Güncelle</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>

                {/* Password section */}
                <View style={s.section}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                        <KeyRound size={15} color={colors.textMuted} />
                        <Text style={[s.sectionLabel, { marginBottom: 0 }]}>PAROLA DEĞİŞTİR</Text>
                    </View>
                    <TextInput
                        style={[s.input, { marginBottom: 10 }]}
                        value={currentPassword}
                        onChangeText={setCurrentPassword}
                        placeholder="Mevcut parola"
                        placeholderTextColor={colors.textMuted}
                        secureTextEntry
                    />
                    <View style={s.inputRow}>
                        <TextInput
                            style={s.input}
                            value={newPassword}
                            onChangeText={setNewPassword}
                            placeholder="Yeni parola (en az 6 karakter)"
                            placeholderTextColor={colors.textMuted}
                            secureTextEntry
                        />
                        <TouchableOpacity
                            style={s.updateBtn}
                            onPress={() => void handleChangePassword()}
                            disabled={changingPassword}
                        >
                            {changingPassword ? (
                                <ActivityIndicator size="small" color={colors.bg} />
                            ) : (
                                <Text style={s.updateBtnTxt}>Kaydet</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>

                {/* Navigation cards */}
                <View style={s.section}>
                    <Text style={s.sectionLabel}>İÇERİKLERİM</Text>
                    {NAV_ITEMS.map((item) => (
                        <TouchableOpacity
                            key={item.screen}
                            style={s.navCard}
                            onPress={() => navigation.navigate(item.screen as any)}
                            activeOpacity={0.75}
                        >
                            <View style={s.navIcon}>{item.icon}</View>
                            <View style={s.navBody}>
                                <Text style={s.navTitle}>{item.title}</Text>
                                <Text style={s.navDesc}>{item.desc}</Text>
                            </View>
                            <ChevronRight size={22} color={colors.textMuted} />
                        </TouchableOpacity>
                    ))}
                </View>

                {/* Security & Danger zone */}
                <View style={s.danger}>
                    <TouchableOpacity style={s.logoutAllBtn} onPress={handleLogoutAll}>
                        <LogOut size={16} color={colors.textSecondary} />
                        <Text style={s.logoutAllTxt}>Tüm Cihazlardan Çıkış Yap</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={s.deleteBtn} onPress={handleDeleteAccount} disabled={deleting}>
                        {deleting ? (
                            <ActivityIndicator size="small" color={colors.danger} />
                        ) : (
                            <Text style={s.deleteBtnTxt}>Hesabı Kalıcı Olarak Sil</Text>
                        )}
                    </TouchableOpacity>
                </View>
            </Animated.View>
        </ScrollView>
    );
}

const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    content: { padding: spacing.lg, paddingBottom: 48, maxWidth: 680, width: '100%', alignSelf: 'center' },
    contentMobile: { padding: spacing.md, paddingBottom: 32 },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg },
    avatarCard: {
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderRadius: radius.xl,
        marginBottom: spacing.lg,
        borderWidth: 1,
        borderColor: colors.border,
    },
    avatar: {
        width: 74,
        height: 74,
        borderRadius: 37,
        backgroundColor: colors.primary,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 14,
    },
    avatarText: { fontSize: 30, fontWeight: '800', color: colors.bg },
    avatarName: { ...typography.h2, marginBottom: 4 },
    avatarSub: { ...typography.caption, color: colors.textMuted },
    section: { marginBottom: spacing.lg },
    sectionLabel: { ...typography.label, marginBottom: 12 },
    inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    input: {
        flex: 1,
        backgroundColor: colors.surface,
        borderRadius: radius.md,
        paddingVertical: 13,
        paddingHorizontal: 14,
        color: colors.textPrimary,
        fontSize: 15,
        borderWidth: 1,
        borderColor: colors.border,
    },
    updateBtn: {
        backgroundColor: colors.primary,
        borderRadius: radius.md,
        paddingVertical: 13,
        paddingHorizontal: 18,
        justifyContent: 'center',
        alignItems: 'center',
    },
    updateBtnTxt: { color: colors.bg, fontWeight: '700', fontSize: 14 },
    navCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderRadius: radius.lg,
        padding: 15,
        borderWidth: 1,
        borderColor: colors.border,
        marginBottom: 10,
    },
    navIcon: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: colors.surfaceHigh,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 14,
    },
    navBody: { flex: 1 },
    navTitle: { ...typography.bodyBold, marginBottom: 3 },
    navDesc: { ...typography.caption },
    danger: { marginTop: spacing.md, alignItems: 'center', gap: 12 },
    logoutAllBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 12,
        paddingHorizontal: 20,
        borderRadius: radius.full,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
    },
    logoutAllTxt: { color: colors.textSecondary, fontWeight: '600', fontSize: 14 },
    deleteBtn: { padding: 12 },
    deleteBtnTxt: { color: colors.danger, fontSize: 14, textDecorationLine: 'underline' },
});
