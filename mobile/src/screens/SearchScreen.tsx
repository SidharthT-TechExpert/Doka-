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
import { Search, X, Sparkles } from 'lucide-react-native';

const CATEGORIES = [
  { name: 'Malayalam Hits', colors: ['#E91429', '#8a0a16'] },
  { name: 'Indie & Pop', colors: ['#283c86', '#45a247'] },
  { name: 'Bollywood', colors: ['#FF416C', '#FF4B2B'] },
  { name: 'Hip-Hop', colors: ['#BA5D07', '#6c3202'] },
  { name: 'Chill & Relax', colors: ['#1A2980', '#26D0CE'] },
  { name: 'Workout & Bass', colors: ['#4776E6', '#8E54E9'] },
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
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <Text style={styles.title}>Search</Text>

        {/* Spotify-style Rounded Search Input */}
        <View style={styles.searchBar}>
          <Search size={20} color="#1DB954" strokeWidth={2.5} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search songs, artists on Doga..."
            placeholderTextColor="#888888"
            value={query}
            onChangeText={handleSearch}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => handleSearch('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <X size={18} color="#888888" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#1DB954" />
            <Text style={styles.loadingText}>Searching ad-free songs...</Text>
          </View>
        ) : query.length > 0 ? (
          <View style={styles.resultsContainer}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Top Results</Text>
              <Text style={styles.resultCount}>{results.length} songs</Text>
            </View>
            {results.map((track, i) => (
              <TrackItem key={track.youtubeId || (track as any).id || i} track={track} queue={results} />
            ))}
            {results.length === 0 && (
              <Text style={styles.emptyText}>No songs found for "{query}".</Text>
            )}
          </View>
        ) : (
          <View style={styles.browseContainer}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Browse All Categories</Text>
              <Sparkles size={18} color="#1DB954" />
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
    backgroundColor: '#0a0a0a',
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 16,
  },
  searchBar: {
    backgroundColor: '#1c1c1e',
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 48,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  searchInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 15,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  scrollContent: {
    paddingBottom: 130,
  },
  loadingContainer: {
    paddingTop: 60,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#888888',
    fontSize: 14,
    fontWeight: '500',
  },
  resultsContainer: {
    marginTop: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  resultCount: {
    color: '#777777',
    fontSize: 13,
    fontWeight: '600',
  },
  emptyText: {
    color: '#8E8E93',
    textAlign: 'center',
    marginTop: 40,
    fontSize: 15,
  },
  browseContainer: {
    marginTop: 14,
  },
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 10,
  },
  categoryCard: {
    width: '48.5%',
    height: 100,
    borderRadius: 10,
    overflow: 'hidden',
  },
  categoryGradient: {
    flex: 1,
    padding: 14,
    justifyContent: 'flex-start',
  },
  categoryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
});
