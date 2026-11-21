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
} from 'react-native';
import { MusicApi, TrackData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { Search, X } from 'lucide-react-native';

const CATEGORIES = [
  { name: 'Pop', color: '#8D67AB' },
  { name: 'Hip-Hop', color: '#BA5D07' },
  { name: 'Kollywood', color: '#E91429' },
  { name: 'Bollywood', color: '#1E3264' },
  { name: 'Chill & Relax', color: '#477D95' },
  { name: 'Workout', color: '#777777' },
  { name: 'Rock', color: '#E61E32' },
  { name: 'Indie', color: '#608108' },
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
      <View style={styles.header}>
        <Text style={styles.title}>Search</Text>

        {/* Search Bar */}
        <View style={styles.searchBar}>
          <Search size={20} color="#000000" />
          <TextInput
            style={styles.searchInput}
            placeholder="What do you want to listen to?"
            placeholderTextColor="#666666"
            value={query}
            onChangeText={handleSearch}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => handleSearch('')}>
              <X size={18} color="#000000" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#1DB954" />
          </View>
        ) : query.length > 0 ? (
          <View style={styles.resultsContainer}>
            <Text style={styles.sectionTitle}>Songs</Text>
            {results.map((track, i) => (
              <TrackItem key={track.youtubeId || (track as any).id || i} track={track} queue={results} />
            ))}
            {results.length === 0 && (
              <Text style={styles.emptyText}>No results found for "{query}".</Text>
            )}
          </View>
        ) : (
          <View style={styles.browseContainer}>
            <Text style={styles.sectionTitle}>Browse all</Text>
            <View style={styles.categoriesGrid}>
              {CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat.name}
                  style={[styles.categoryTile, { backgroundColor: cat.color }]}
                  onPress={() => handleSearch(cat.name)}
                >
                  <Text style={styles.categoryText}>{cat.name}</Text>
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
    backgroundColor: '#121212',
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 16,
  },
  searchBar: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 46,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 15,
    color: '#000000',
    fontWeight: '500',
  },
  scrollContent: {
    paddingBottom: 120,
  },
  loadingContainer: {
    paddingTop: 40,
    alignItems: 'center',
  },
  resultsContainer: {
    marginTop: 10,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  emptyText: {
    color: '#B3B3B3',
    textAlign: 'center',
    marginTop: 30,
    fontSize: 15,
  },
  browseContainer: {
    marginTop: 12,
    paddingHorizontal: 16,
  },
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  categoryTile: {
    width: '48%',
    height: 96,
    borderRadius: 8,
    padding: 12,
    justifyContent: 'flex-start',
  },
  categoryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
