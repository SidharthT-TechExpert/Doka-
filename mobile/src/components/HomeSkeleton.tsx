import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing, Dimensions } from 'react-native';
import { colors, radii } from '../theme/theme';

export const HomeSkeleton: React.FC = () => {
  const pulseAnim = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.7,
          duration: 800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.3,
          duration: 800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    ).start();
  }, [pulseAnim]);

  return (
    <View style={styles.container}>
      {/* Header Bar */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Animated.View style={[styles.shimmerBox, { width: 90, height: 28, opacity: pulseAnim }]} />
          <Animated.View style={[styles.shimmerBox, { width: 70, height: 20, borderRadius: 10, opacity: pulseAnim }]} />
        </View>
        <Animated.View style={[styles.shimmerBox, { width: 85, height: 32, borderRadius: 16, opacity: pulseAnim }]} />
      </View>

      {/* Greeting Title */}
      <View style={styles.greetingWrapper}>
        <Animated.View style={[styles.shimmerBox, { width: 160, height: 26, opacity: pulseAnim }]} />
      </View>

      {/* Filter Pills */}
      <View style={styles.pillsRow}>
        <Animated.View style={[styles.shimmerBox, { width: 50, height: 32, borderRadius: radii.full, opacity: pulseAnim }]} />
        <Animated.View style={[styles.shimmerBox, { width: 70, height: 32, borderRadius: radii.full, opacity: pulseAnim }]} />
        <Animated.View style={[styles.shimmerBox, { width: 65, height: 32, borderRadius: radii.full, opacity: pulseAnim }]} />
        <Animated.View style={[styles.shimmerBox, { width: 75, height: 32, borderRadius: radii.full, opacity: pulseAnim }]} />
        <Animated.View style={[styles.shimmerBox, { width: 80, height: 32, borderRadius: radii.full, opacity: pulseAnim }]} />
      </View>

      {/* 2x2 Grid Shortcuts */}
      <View style={styles.gridContainer}>
        {[1, 2, 3, 4].map((i) => (
          <View key={i} style={styles.gridCard}>
            <Animated.View style={[styles.gridThumb, { opacity: pulseAnim }]} />
            <View style={styles.gridTextContainer}>
              <Animated.View style={[styles.shimmerBox, { width: '80%', height: 12, opacity: pulseAnim }]} />
            </View>
          </View>
        ))}
      </View>

      {/* Trending Carousel Section */}
      <View style={styles.sectionTitleRow}>
        <Animated.View style={[styles.shimmerBox, { width: 180, height: 20, opacity: pulseAnim }]} />
      </View>
      <View style={styles.carouselRow}>
        {[1, 2, 3].map((i) => (
          <View key={i} style={styles.carouselCard}>
            <Animated.View style={[styles.carouselThumb, { opacity: pulseAnim }]} />
            <Animated.View style={[styles.shimmerBox, { width: 100, height: 12, marginTop: 8, opacity: pulseAnim }]} />
            <Animated.View style={[styles.shimmerBox, { width: 70, height: 10, marginTop: 4, opacity: pulseAnim }]} />
          </View>
        ))}
      </View>

      {/* All Songs Section */}
      <View style={styles.sectionTitleRow}>
        <Animated.View style={[styles.shimmerBox, { width: 120, height: 20, opacity: pulseAnim }]} />
      </View>
      <View style={styles.songList}>
        {[1, 2, 3, 4].map((i) => (
          <View key={i} style={styles.songRow}>
            <Animated.View style={[styles.songThumb, { opacity: pulseAnim }]} />
            <View style={styles.songTextContainer}>
              <Animated.View style={[styles.shimmerBox, { width: '60%', height: 14, opacity: pulseAnim }]} />
              <Animated.View style={[styles.shimmerBox, { width: '40%', height: 10, marginTop: 6, opacity: pulseAnim }]} />
            </View>
            <Animated.View style={[styles.shimmerBox, { width: 20, height: 20, borderRadius: 10, opacity: pulseAnim }]} />
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingBottom: 40,
  },
  shimmerBox: {
    backgroundColor: colors.bgElevated,
    borderRadius: radii.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  greetingWrapper: {
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  pillsRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 18,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 24,
  },
  gridCard: {
    width: '48.5%',
    height: 56,
    backgroundColor: colors.bgCard,
    borderRadius: radii.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  gridThumb: {
    width: 56,
    height: 56,
    backgroundColor: colors.bgElevated,
  },
  gridTextContainer: {
    flex: 1,
    paddingHorizontal: 10,
  },
  sectionTitleRow: {
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  carouselRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 14,
    marginBottom: 28,
  },
  carouselCard: {
    width: 140,
  },
  carouselThumb: {
    width: 140,
    height: 140,
    borderRadius: radii.md,
    backgroundColor: colors.bgElevated,
  },
  songList: {
    paddingHorizontal: 16,
    gap: 14,
  },
  songRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
  },
  songThumb: {
    width: 48,
    height: 48,
    borderRadius: radii.sm + 2,
    backgroundColor: colors.bgElevated,
  },
  songTextContainer: {
    flex: 1,
    marginLeft: 12,
  },
});
