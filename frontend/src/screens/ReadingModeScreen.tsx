import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, radius } from '../theme';
import { FileText } from 'lucide-react-native';

export default function ReadingModeScreen() {
    return (
        <View style={styles.container}>
            <View style={styles.iconWrap}>
                <FileText size={48} color={colors.tertiary} />
            </View>
            <Text style={styles.title}>Okuma Modu</Text>
            <Text style={styles.sub}>Bu sayfa yakında hazır olacak.</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 32,
    },
    iconWrap: {
        width: 88,
        height: 88,
        borderRadius: radius.xl,
        backgroundColor: colors.tertiaryDim,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
    title: {
        fontSize: 22,
        fontWeight: '700',
        color: colors.textPrimary,
    },
    sub: {
        fontSize: 15,
        color: colors.textMuted,
        textAlign: 'center',
    },
});
