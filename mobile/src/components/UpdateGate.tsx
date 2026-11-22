import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, StatusBar } from 'react-native';
import * as Updates from 'expo-updates';
import { Radio } from 'lucide-react-native';

interface UpdateGateProps {
  children: React.ReactNode;
}

export const UpdateGate: React.FC<UpdateGateProps> = ({ children }) => {
  const [isReady, setIsReady] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Starting Doga...');

  useEffect(() => {
    let isMounted = true;

    async function checkAndUpdate() {
      // In development or if updates disabled, launch immediately
      if (__DEV__ || !Updates.isEnabled) {
        if (isMounted) setIsReady(true);
        return;
      }

      try {
        if (isMounted) setStatusMessage('Checking for updates...');

        // 4-second safety timeout so app never blocks indefinitely if offline
        const timeoutPromise = new Promise<{ timeout: boolean }>((resolve) =>
          setTimeout(() => resolve({ timeout: true }), 4000)
        );

        const checkPromise = (async () => {
          const update = await Updates.checkForUpdateAsync();
          return { timeout: false, update };
        })();

        const result = await Promise.race([checkPromise, timeoutPromise]);

        if (result.timeout) {
          console.log('[UpdateGate] Update check timed out, proceeding to app.');
          if (isMounted) setIsReady(true);
          return;
        }

        if (!result.timeout && 'update' in result && result.update?.isAvailable) {
          if (isMounted) setStatusMessage('New version found! Downloading update...');
          const fetchResult = await Updates.fetchUpdateAsync();
          if (fetchResult.isNew) {
            if (isMounted) setStatusMessage('Update ready! Launching new version...');
            await Updates.reloadAsync();
            return;
          }
        }
      } catch (err: any) {
        console.warn('[UpdateGate] Update check error:', err?.message);
      } finally {
        if (isMounted) setIsReady(true);
      }
    }

    checkAndUpdate();

    return () => {
      isMounted = false;
    };
  }, []);

  if (!isReady) {
    return (
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />
        <View style={styles.content}>
          <View style={styles.logoRow}>
            <Radio size={42} color="#1DB954" strokeWidth={2.5} />
            <Text style={styles.brandName}>Doga</Text>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>100% AD-FREE MUSIC</Text>
          </View>
          <ActivityIndicator size="large" color="#1DB954" style={styles.spinner} />
          <Text style={styles.statusText}>{statusMessage}</Text>
        </View>
      </View>
    );
  }

  return <>{children}</>;
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  brandName: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  badge: {
    backgroundColor: 'rgba(29, 185, 84, 0.15)',
    borderColor: '#1DB954',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 36,
  },
  badgeText: {
    color: '#1DB954',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  spinner: {
    marginBottom: 16,
  },
  statusText: {
    color: '#8E8E93',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
});
