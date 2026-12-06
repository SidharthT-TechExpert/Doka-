import React, { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  StatusBar,
  FlatList,
  Platform,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MusicApi, TrackData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { Search, X, Compass } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

const CATEGORIES = [
  { name: 'Tamil Hits', colors: ['#E91429', '#8a0a16'] },
  { name: 'Hindi & Bollywood', colors: ['#FF416C', '#FF4B2B'] },
  { name: 'English Pop', colors: ['#19C66A', '#0D7B40'] },
  { name: 'Malayalam Hits', colors: ['#BA5D07', '#6c3202'] },
  { name: 'Melody Classics', colors: ['#1A2980', '#26D0CE'] },
  { name: 'Chill & Relax', colors: ['#0f2027', '#203a43'] },
  { name: 'Workout Bass', colors: ['#4776E6', '#8E54E9'] },
  { name: 'Party Hits', colors: ['#780206', '#061161'] },
];

export const SearchScreen: React.FC = () => {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TrackData[]>([]);
  const [loading, setLoading] = useState(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const executeSearch = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const lower = trimmed.toLowerCase();
      const [ytResults, uploadedTracks] = await Promise.all([
        MusicApi.search(trimmed).catch(() => [] as TrackData[]),
        MusicApi.getUploadedTracks().catch(() => [] as TrackData[]),
      ]);
      const matchedUploads = uploadedTracks.filter(
        (u) =>
          (u.title || '').toLowerCase().includes(lower) ||
          (u.artist || '').toLowerCase().includes(lower) ||
          (u.album || '').toLowerCase().includes(lower),
      );
      const seen = new Set(matchedUploads.map((t) => t.youtubeId));
      const merged = [
        ...matchedUploads,
        ...ytResults.filter((t) => !seen.has(t.youtubeId || (t as any).id)),
      ];
      setResults(merged);
    } catch (err) {
      console.warn('Search error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleChangeText = (text: string) => {
    setQuery(text);
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (!text.trim()) {
      setResults([]);
      setLoading(false);
      return;
    }
    // 220ms debounce gives silky responsive typing without backend spam
    debounceTimerRef.current = setTimeout(() => {
      executeSearch(text);
    }, 220);
  };

  const handleClear = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setQuery('');
    setResults([]);
    setLoading(false);
    Keyboard.dismiss();
  };

  const handleCategoryPress = (categoryName: string) => {
    Keyboard.dismiss();
    setQuery(categoryName);
    executeSearch(categoryName);
  };

  const renderHeader = () => (
    <View>
      {query.length > 0 ? (
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Top Results</Text>
          <Text style={styles.resultCount}>{results.length} songs</Text>
        </View>
      ) : (
        <View style={styles.browseContainer}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Compass size={18} color={colors.primary} />
              <Text style={styles.sectionTitle}>Browse Categories</Text>
            </View>
          </View>
          <View style={styles.categoriesGrid}>
            {CATEGORIES.map((cat) => (
              <TouchableOpacity
                key={cat.name}
                activeOpacity={0.8}
                delayPressIn={0}
                style={[styles.categoryCardWrapper, isDesktop && styles.desktopCategoryCardWrapper]}
                onPress={() => handleCategoryPress(cat.name)}
              >
                <LinearGradient
                  colors={cat.colors as [string, string]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.categoryCard, isDesktop && styles.desktopCategoryCard]}
                >
                  <Text style={styles.categoryName}>{cat.name}</Text>
                </LinearGradient>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}
    </View>
  );

  const renderEmpty = () => {
    if (loading) {
      return (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Searching ad-free songs...</Text>
        </View>
      );
    }
    if (query.length > 0 && results.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>No songs found for "{query}".</Text>
          <Text style={styles.emptySubText}>Try searching for an artist, track title, or album.</Text>
        </View>
      );
    }
    return null;
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bgPrimary} />
      <View style={styles.header}>
        <Text style={styles.title}>Search</Text>

        {/* Modern Pill Search Input */}
        <View style={styles.searchBar}>
          <Search size={19} color={colors.primary} strokeWidth={2.4} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search songs, artists on Doga..."
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={handleChangeText}
            returnKeyType="search"
            onSubmitEditing={() => Keyboard.dismiss()}
            autoCorrect={false}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={handleClear} delayPressIn={0} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <X size={17} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* High performance virtualized list with instant item layout */}
        <FlatList
        style={styles.list}
        data={query.length > 0 ? results : []}
        keyExtractor={(item, index) => item.youtubeId || (item as any).id || String(index)}
        renderItem={({ item, index }) => (
          <TrackItem track={item} index={index} queue={results} />
        )}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmpty}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={[styles.scrollContent, isDesktop && styles.desktopScrollContent]}
        showsVerticalScrollIndicator={Platform.OS === 'web'}
        keyboardShouldPersistTaps="handled"
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    backgroundColor: colors.bgPrimary,
  },
  list: {
    flex: 1,
    minHeight: 0,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 10 : 12,
    paddingBottom: 14,
    backgroundColor: colors.bgPrimary,
  },
  title: {
    ...typography.h1,
    color: colors.textPrimary,
    marginBottom: 14,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgElevated,
    borderRadius: radii.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '500',
    padding: 0,
  },
  scrollContent: {
    paddingBottom: spacing.bottomInset,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '800',
  },
  resultCount: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  browseContainer: {
    marginTop: 4,
  },
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    gap: 10,
    marginTop: 8,
  },
  categoryCardWrapper: {
    width: '48%',
    borderRadius: radii.md,
    overflow: 'hidden',
  },
  desktopCategoryCardWrapper: {
    width: '23.5%',
    minWidth: 160,
  },
  desktopScrollContent: {
    paddingHorizontal: 28,
    maxWidth: 1360,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 60,
  },
  categoryCard: {
    height: 90,
    padding: 14,
    justifyContent: 'flex-start',
  },
  desktopCategoryCard: {
    height: 108,
    padding: 16,
    justifyContent: 'flex-end',
  },
  categoryName: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 12,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    paddingHorizontal: 28,
  },
  emptyText: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySubText: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: 'center',
  },
});
