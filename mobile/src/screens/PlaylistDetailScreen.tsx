import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
} from 'react-native';
import { MusicApi, PlaylistData } from '../api/client';
import { TrackItem } from '../components/TrackItem';
import { usePlayerStore } from '../store/playerStore';
import { ChevronLeft, Heart, Play, Shuffle, MoreVertical } from 'lucide-react-native';

export const PlaylistDetailScreen: React.FC<{ route: any; navigation: any }> = ({
  route,
  navigation,
}) => {
  const { playlistId } = route.params;
  const [playlist, setPlaylist] = useState<PlaylistData | null>(null);
  const [loading, setLoading] = useState(true);

  const { playTrack } = usePlayerStore();

  useEffect(() => {
    loadPlaylist();
  }, [playlistId]);

  const loadPlaylist = async () => {
    try {
      setLoading(true);
      const data = await MusicApi.getPlaylistById(playlistId);
      setPlaylist(data);
    } catch (err) {
      console.warn('Playlist detail error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePlayAll = () => {
    if (playlist && playlist.tracks && playlist.tracks.length > 0) {
      playTrack(playlist.tracks[0], playlist.tracks);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color="#1DB954" />
      </SafeAreaView>
    );
  }

  if (!playlist) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <Text style={styles.errorText}>Playlist not found.</Text>
      </SafeAreaView>
    );
  }

  const tracks = playlist.tracks || [];

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Navigation Bar */}
        <View style={styles.navBar}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <ChevronLeft size={28} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Artwork Header */}
        <View style={styles.header}>
          {playlist.coverUrl ? (
            <Image source={{ uri: playlist.coverUrl }} style={styles.cover} />
          ) : (
            <View style={[styles.cover, styles.coverFallback]} />
          )}

          <Text style={styles.title}>{playlist.title}</Text>
          {playlist.description ? (
            <Text style={styles.description}>{playlist.description}</Text>
          ) : null}

          <Text style={styles.meta}>
            Doka Stream • {tracks.length} songs
          </Text>
        </View>

        {/* Action Controls Bar */}
        <View style={styles.actionsBar}>
          <View style={styles.leftActions}>
            <TouchableOpacity style={styles.actionIcon}>
              <Heart size={24} color="#B3B3B3" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionIcon}>
              <MoreVertical size={24} color="#B3B3B3" />
            </TouchableOpacity>
          </View>

          <View style={styles.rightActions}>
            <TouchableOpacity style={styles.playButton} onPress={handlePlayAll}>
              <Play size={26} color="#000000" fill="#000000" style={{ marginLeft: 3 }} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Track List */}
        <View style={styles.trackList}>
          {tracks.map((track, idx) => (
            <TrackItem
              key={track.youtubeId || (track as any).id || idx}
              track={track}
              index={idx}
              queue={tracks}
            />
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121212',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: 120,
  },
  navBar: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  backButton: {
    padding: 4,
  },
  header: {
    alignItems: 'center',
    paddingHorizontal: 24,
    marginTop: 10,
  },
  cover: {
    width: 200,
    height: 200,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 10,
    elevation: 8,
    backgroundColor: '#282828',
  },
  coverFallback: {
    backgroundColor: '#3E3E3E',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 20,
  },
  description: {
    color: '#B3B3B3',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  meta: {
    color: '#B3B3B3',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  actionsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 20,
    marginBottom: 10,
  },
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  actionIcon: {
    padding: 6,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  playButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#1DB954',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 6,
  },
  trackList: {
    marginTop: 8,
  },
  errorText: {
    color: '#FFFFFF',
    fontSize: 16,
  },
});
