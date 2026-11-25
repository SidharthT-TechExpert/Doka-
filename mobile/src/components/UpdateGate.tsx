import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  StatusBar,
  Dimensions,
  Platform,
} from 'react-native';
import * as Updates from 'expo-updates';
import { DogaLogo } from './DogaLogo';
import { Radio, Sparkles, ShieldCheck } from 'lucide-react-native';

const { width } = Dimensions.get('window');

interface UpdateGateProps {
  children: React.ReactNode;
}

export const UpdateGate: React.FC<UpdateGateProps> = ({ children }) => {
  const [isReady, setIsReady] = useState(Platform.OS === 'web');
  const [statusMessage, setStatusMessage] = useState('Starting Doga Pure Music...');
  const [subMessage, setSubMessage] = useState('Connecting to high-speed stream engine');

  // Animation values
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rippleAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0.1)).current;
  const fadeOutAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Web receives live Vercel static builds directly; skip native OTA gate splash completely
    if (Platform.OS === 'web') {
      setIsReady(true);
      return;
    }

    // 1. Continuous breathing / pulsating animation for the brand logo
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.08,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1.0,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    ).start();

    // 2. Concentric ripple wave animation
    Animated.loop(
      Animated.timing(rippleAnim, {
        toValue: 1,
        duration: 2000,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      })
    ).start();

    // 3. Smooth progress bar simulation
    Animated.timing(progressAnim, {
      toValue: 0.45,
      duration: 800,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();

    let isMounted = true;
    const startTime = Date.now();

    async function checkAndUpdate() {
      try {
        if (isMounted) {
          setStatusMessage('Checking for updates...');
          setSubMessage('Verifying latest release and audio assets');
        }

        // Animate progress to 60%
        Animated.timing(progressAnim, {
          toValue: 0.65,
          duration: 600,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }).start();

        if (!__DEV__ && Updates.isEnabled) {
          // Generous timeout of 6000ms so cellular / mobile data reliably completes OTA check
          const timeoutPromise = new Promise<{ timeout: boolean }>((resolve) =>
            setTimeout(() => resolve({ timeout: true }), 6000)
          );

          const checkPromise = (async () => {
            const update = await Updates.checkForUpdateAsync();
            return { timeout: false, update };
          })();

          const result = await Promise.race([checkPromise, timeoutPromise]);

          if (!result.timeout && 'update' in result && result.update?.isAvailable) {
            if (isMounted) {
              setStatusMessage('Downloading latest version...');
              setSubMessage('Installing new features and fixes');
            }

            Animated.timing(progressAnim, {
              toValue: 0.88,
              duration: 800,
              easing: Easing.out(Easing.quad),
              useNativeDriver: false,
            }).start();

            const fetchResult = await Updates.fetchUpdateAsync();
            if (fetchResult.isNew) {
              if (isMounted) {
                setStatusMessage('Update ready! Launching...');
                setSubMessage('Restarting app with new update');
              }

              Animated.timing(progressAnim, {
                toValue: 1.0,
                duration: 300,
                useNativeDriver: false,
              }).start();

              await Updates.reloadAsync();
              return;
            }
          } else if (result.timeout) {
            // If timed out due to slow network, continue fetching in the background!
            Updates.fetchUpdateAsync().catch(() => {});
          }
        }
      } catch (err: any) {
        console.warn('[UpdateGate] Update check error:', err?.message);
      } finally {
        // Ensure progress fills to 100%
        Animated.timing(progressAnim, {
          toValue: 1.0,
          duration: 400,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }).start();

        if (isMounted) {
          setStatusMessage('Ready! Welcome to Doga');
          setSubMessage('100% Ad-Free • 320kbps Audio');
        }

        // Fast polished transition (minimum 350ms so brand splash is visible without stalling user)
        const elapsed = Date.now() - startTime;
        const delay = Math.max(0, 350 - elapsed);

        setTimeout(() => {
          if (!isMounted) return;
          // Smooth fade out transition into app
          Animated.timing(fadeOutAnim, {
            toValue: 0,
            duration: 220,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }).start(() => {
            if (isMounted) setIsReady(true);
          });
        }, delay);
      }
    }

    checkAndUpdate();

    return () => {
      isMounted = false;
    };
  }, []);

  if (isReady) {
    return <>{children}</>;
  }

  // Ripple interpolation
  const rippleScale = rippleAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.8, 2.2],
  });

  const rippleOpacity = rippleAnim.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [0.5, 0.25, 0],
  });

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={styles.rootContainer}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" />
      {/* Background content rendered underneath so it pre-mounts seamlessly */}
      <View style={styles.childContainer}>{children}</View>

      {/* Animated Overlay Loading Screen */}
      <Animated.View style={[styles.loadingOverlay, { opacity: fadeOutAnim }]}>
        <View style={styles.centerSection}>
          {/* Pulsating Glowing Logo with Audio Radar Ripple */}
          <View style={styles.logoWrapper}>
            <Animated.View
              style={[
                styles.rippleRing,
                {
                  transform: [{ scale: rippleScale }],
                  opacity: rippleOpacity,
                },
              ]}
            />
            <Animated.View
              style={[
                styles.logoCard,
                {
                  transform: [{ scale: pulseAnim }],
                },
              ]}
            >
              <DogaLogo size={52} />
            </Animated.View>
          </View>

          {/* Brand Wordmark */}
          <View style={styles.brandContainer}>
            <Text style={styles.brandTitle}>Doga</Text>
            <View style={styles.adFreePill}>
              <ShieldCheck size={12} color="#1DB954" strokeWidth={2.5} />
              <Text style={styles.adFreeText}>100% AD-FREE</Text>
            </View>
          </View>

          {/* Subtitle */}
          <Text style={styles.tagline}>Pure Audio Streaming Engine</Text>

          {/* Premium Glowing Micro Progress Bar */}
          <View style={styles.progressBarTrack}>
            <Animated.View style={[styles.progressBarFill, { width: progressWidth }]} />
          </View>

          {/* Dynamic Status Messages */}
          <View style={styles.statusBox}>
            <Text style={styles.statusTitle}>{statusMessage}</Text>
            <Text style={styles.statusSubtitle}>{subMessage}</Text>
          </View>
        </View>

        {/* Footer info */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>High-Fidelity Lossless • Ultra-Fast Stream</Text>
          <Text style={styles.footerVersion}>
            v1.0.0 {Updates.updateId ? `(OTA: ${Updates.updateId.slice(0, 8)})` : '(Production)'}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  childContainer: {
    ...StyleSheet.absoluteFillObject,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Platform.OS === 'ios' ? 70 : 50,
    paddingHorizontal: 24,
    zIndex: 99999,
  },
  centerSection: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  logoWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
    width: 120,
    height: 120,
  },
  rippleRing: {
    position: 'absolute',
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 1.5,
    borderColor: '#1DB954',
  },
  logoCard: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: '#141414',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(29, 185, 84, 0.4)',
    shadowColor: '#1DB954',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 16,
  },
  brandContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 40,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  adFreePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(29, 185, 84, 0.12)',
    borderColor: '#1DB954',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 14,
  },
  adFreeText: {
    color: '#1DB954',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  tagline: {
    color: '#777777',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 36,
  },
  progressBarTrack: {
    width: Math.min(width - 96, 260),
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
    marginBottom: 20,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#1DB954',
    borderRadius: 2,
  },
  statusBox: {
    alignItems: 'center',
    gap: 4,
  },
  statusTitle: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  statusSubtitle: {
    color: '#737373',
    fontSize: 12.5,
    fontWeight: '500',
    textAlign: 'center',
  },
  footer: {
    alignItems: 'center',
    gap: 4,
  },
  footerText: {
    color: '#555555',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  footerVersion: {
    color: '#383838',
    fontSize: 11,
    fontWeight: '500',
  },
});