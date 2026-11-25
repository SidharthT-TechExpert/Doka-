import { useEffect, useState, useCallback } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ScreenOrientation from 'expo-screen-orientation';

export type AppOrientationMode = 'auto' | 'portrait' | 'landscape';

const STORAGE_KEY_ORIENTATION = '@doka_orientation_mode_v2';

class OrientationManager {
  private currentMode: AppOrientationMode = 'auto';
  private listeners: Set<(mode: AppOrientationMode) => void> = new Set();
  private isInitialized = false;

  async init(): Promise<void> {
    if (this.isInitialized) return;
    this.isInitialized = true;

    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY_ORIENTATION);
      if (saved && (saved === 'auto' || saved === 'portrait' || saved === 'landscape')) {
        this.currentMode = saved as AppOrientationMode;
      }
      await this.applyOrientation(this.currentMode);
    } catch (err) {
      console.warn('[OrientationManager] Init warning:', err);
      // Fallback: unlock orientation so system auto-rotate works
      this.applyOrientation('auto').catch(() => {});
    }
  }

  getMode(): AppOrientationMode {
    return this.currentMode;
  }

  async setMode(mode: AppOrientationMode): Promise<void> {
    this.currentMode = mode;
    this.notify();
    try {
      await AsyncStorage.setItem(STORAGE_KEY_ORIENTATION, mode);
    } catch {}
    await this.applyOrientation(mode);
  }

  async toggleOrientation(): Promise<AppOrientationMode> {
    // If currently portrait -> switch to landscape; if landscape -> switch to portrait; or toggle to auto
    const nextMode: AppOrientationMode = this.currentMode === 'portrait' ? 'landscape' : 'portrait';
    await this.setMode(nextMode);
    return nextMode;
  }

  private async applyOrientation(mode: AppOrientationMode): Promise<void> {
    if (Platform.OS === 'web') return;

    try {
      if (mode === 'portrait') {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      } else if (mode === 'landscape') {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
      } else {
        // 'auto' follows the system auto-rotate setting
        await ScreenOrientation.unlockAsync();
      }
    } catch (err) {
      console.warn('[OrientationManager] Apply orientation error:', err);
    }
  }

  subscribe(listener: (mode: AppOrientationMode) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((cb) => cb(this.currentMode));
  }
}

export const OrientationService = new OrientationManager();

/**
 * Custom hook to dynamically observe screen orientation and window dimensions.
 * Provides instant recalculation on device rotation across Android, iOS, and Web.
 */
export function useOrientation() {
  const { width, height } = useWindowDimensions();
  const [mode, setModeState] = useState<AppOrientationMode>(() => OrientationService.getMode());

  useEffect(() => {
    const unsub = OrientationService.subscribe((newMode) => {
      setModeState(newMode);
    });
    return unsub;
  }, []);

  const isLandscape = width > height;

  const setOrientation = useCallback(async (newMode: AppOrientationMode) => {
    await OrientationService.setMode(newMode);
  }, []);

  const toggleOrientation = useCallback(async () => {
    return await OrientationService.toggleOrientation();
  }, []);

  return {
    width,
    height,
    isLandscape,
    orientationMode: mode,
    setOrientation,
    toggleOrientation,
  };
}
