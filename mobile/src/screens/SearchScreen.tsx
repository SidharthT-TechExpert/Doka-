import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MusicApi, TrackData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { Search, X, Sparkles, Compass } from 'lucide-react-native';
import { colors, radii, spacing, typography } from '../theme/theme';

const CATEGORIES = [
  { name: 'Malayalam Hits', colors: ['#E91429', '#8a0a16'] },
  { name: 'Indie & Pop', colors: ['#19C66A', '#0D7B40'] },
  { name: 'Bollywood', colors: ['#FF416C', '#FF4B2B'] },
  { name: 'Hip-Hop & Rap', colors: ['#BA5D07', '#6c3202'] },
  { name: 'Chill & Relax', colors: ['#1A2980', '#26D0CE'] },
  { name: 'Workout Bass', colors: ['#4776E6', '#8E54E9'] },
  { name: 'Rock Classics', colors: ['#780206', '#061161'] },
  { name: 'Focus & Study', colors: ['#0f2027', '#203a43'] },
];

export const SearchScreen: React.FC = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TrackData[]>([]);
  const [loading, setLoading] = useState(false);

  const handleSearch = async (text: string) => {
    setQuery(text);
    if (!text.trim()) {
      setResults([]);
      return;
    }

    setLoading(true);
    try {
      const data = await MusicApi.search(text.trim());
      setResults(data);
    } catch (err) {
      console.warn('Search error:', err);
    } finally {
      setLoading(false);
    }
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
            onChangeText={handleSearch}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => handleSearch('')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <X size={17} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Searching ad-free songs...</Text>
          </View>
        ) : query.length > 0 ? (
          <View style={styles.resultsContainer}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Top Results</Text>
              <Text style={styles.resultCount}>{results.length} songs</Text>
            </View>
            {results.map((track, i) => (
              <TrackItem key={track.youtubeId || (track as any).id || i} track={track} index={i} queue={results} />
            ))}
            {results.length === 0 && (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No songs found for "{query}".</Text>
                <Text style={styles.emptySubText}>Try searching for an artist, track title, or album.</Text>
              </View>
            )}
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
                  style={styles.categoryCard}
                  activeOpacity={0.85}
                  onPress={() => handleSearch(cat.name)}
                >
                  <LinearGradient
                    colors={cat.colors as any}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.categoryGradient}
                  >
                    <Text style={styles.categoryText}>{cat.name}</Text>
                  </LinearGradient>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPrimary,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
  },
  title: {
    ...typography.h1,
    fontSize: 26,
    marginBottom: 14,
  },
  searchBar: {
    backgroundColor: colors.bgElevated,
    borderRadius: radii.full,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 48,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  searchInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 14.5,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  scrollContent: {
    paddingBottom: spacing.bottomInset,
  },
  loadingContainer: {
    paddingTop: 60,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  resultsContainer: {
    marginTop: 6,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    ...typography.h3,
  },
  resultCount: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 50,
    paddingHorizontal: 30,
  },
  emptyText: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubText: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
  browseContainer: {
    marginTop: 12,
  },
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 10,
  },
  categoryCard: {
    width: '48.5%',
    height: 94,
    borderRadius: radii.md,
    overflow: 'hidden',
  },
  categoryGradient: {
    flex: 1,
    padding: 14,
    justifyContent: 'flex-start',
  },
  categoryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
});
