import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppNavigator } from './src/navigation/AppNavigator';
import { UpdateGate } from './src/components/UpdateGate';

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <UpdateGate>
        <AppNavigator />
      </UpdateGate>
    </SafeAreaProvider>
  );
}
