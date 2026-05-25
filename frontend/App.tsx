import React from 'react';
import { Image } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import UploadScreen from './src/screens/UploadScreen';
import DecksScreen from './src/screens/DecksScreen';
import DeckDetailScreen from './src/screens/DeckDetailScreen';
import QuizModeScreen from './src/screens/QuizModeScreen';
import QuizScreen from './src/screens/QuizScreen';
import QuizResultScreen from './src/screens/QuizResultScreen';
import DashboardScreen from './src/screens/DashboardScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import SentenceDecksScreen from './src/screens/SentenceDecksScreen';
import SentenceDeckDetailScreen from './src/screens/SentenceDeckDetailScreen';
import ProfileDetailsScreen from './src/screens/ProfileDetailsScreen';
import VocabularyLibraryScreen from './src/screens/VocabularyLibraryScreen';
import StatsScreen from './src/screens/StatsScreen';
import ReadingModeScreen from './src/screens/ReadingModeScreen';
import { RootStackParamList } from './src/types/navigation';
import { AuthProvider } from './src/context/AuthContext';
import { Platform } from 'react-native';

export type { RootStackParamList };

const Stack = createNativeStackNavigator<RootStackParamList>();

const darkHeader = {
    headerStyle: { backgroundColor: '#1a1a1a' },
    headerTintColor: '#ffffff',
    headerTitleStyle: { fontWeight: 'bold' as const },
};

export default function App() {
    return (
        <AuthProvider>
            {Platform.OS === 'web' && (
                <style dangerouslySetInnerHTML={{__html: `
                    /* Custom Premium Scrollbar Styles */
                    ::-webkit-scrollbar {
                        width: 10px;
                        height: 10px;
                    }
                    ::-webkit-scrollbar-track {
                        background: #080C16; /* match colors.bg */
                    }
                    ::-webkit-scrollbar-thumb {
                        background: #28396C; /* theme navy/blue */
                        border-radius: 5px;
                        border: 2px solid #080C16;
                        transition: background 0.3s ease;
                    }
                    ::-webkit-scrollbar-thumb:hover {
                        background: #B5E18B; /* theme sage green */
                    }

                    /* Firefox Support */
                    * {
                        scrollbar-width: thin;
                        scrollbar-color: #28396C #080C16;
                    }
                `}} />
            )}
            <NavigationContainer>
                <Stack.Navigator initialRouteName="Upload" screenOptions={darkHeader}>
                    <Stack.Screen
                        name="Upload"
                        component={UploadScreen}
                        options={{
                            title: 'LinguScan',
                            headerTitle: () => (
                                <Image
                                    source={require('./logo.png')}
                                    style={{ width: 200, height: 52, resizeMode: 'contain' }}
                                />
                            ),
                        }}
                    />
                    <Stack.Screen name="Decks" component={DecksScreen} options={{ title: 'Destelerim' }} />
                    <Stack.Screen name="DeckDetail" component={DeckDetailScreen} options={({ route }) => ({ title: route.params.deckName })} />
                    <Stack.Screen name="SentenceDecks" component={SentenceDecksScreen} options={{ title: 'Cümlelerim' }} />
                    <Stack.Screen name="SentenceDeckDetail" component={SentenceDeckDetailScreen} options={({ route }) => ({ title: route.params.deckName })} />
                    <Stack.Screen name="QuizMode" component={QuizModeScreen} options={{ title: 'Quiz Modu' }} />
                    <Stack.Screen name="Quiz" component={QuizScreen} options={{ title: 'Quiz', headerBackVisible: false }} />
                    <Stack.Screen name="QuizResult" component={QuizResultScreen} options={{ title: 'Sonuçlar', headerBackVisible: false }} />
                    <Stack.Screen name="Dashboard" component={DashboardScreen} options={{ title: 'İlerleme Paneli' }} />
                    <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Ayarlar' }} />
                    <Stack.Screen name="ProfileDetails" component={ProfileDetailsScreen} options={{ title: 'Profil Ayrıntıları' }} />
                    <Stack.Screen name="VocabularyLibrary" component={VocabularyLibraryScreen} options={{ title: 'Kelime Kütüphanesi' }} />
                    <Stack.Screen name="Stats" component={StatsScreen} options={{ title: 'İstatistikler' }} />
                    <Stack.Screen name="ReadingMode" component={ReadingModeScreen} options={{ title: 'Okuma Modu' }} />
                </Stack.Navigator>
            </NavigationContainer>
        </AuthProvider>
    );
}
