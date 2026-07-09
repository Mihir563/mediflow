// Root layout — wraps everything in AuthProvider and sets up the router
import 'react-native-url-polyfill/auto';
import { Stack } from 'expo-router';
import { AuthProvider } from '@/lib/AuthContext';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StyleSheet } from 'react-native';

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <AuthProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)/login" />
          <Stack.Screen name="(auth)/select-store" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="item/[id]" options={{ headerShown: false, presentation: 'card' }} />
          <Stack.Screen name="transaction/[id]" options={{ headerShown: false, presentation: 'card' }} />
          <Stack.Screen name="new-sale" options={{ headerShown: false, presentation: 'modal' }} />
          <Stack.Screen name="new-purchase" options={{ headerShown: false, presentation: 'modal' }} />
        </Stack>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
