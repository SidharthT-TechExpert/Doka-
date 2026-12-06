import React, { useEffect, useState, useRef } from 'react';
import { View, StyleSheet, Platform, Keyboard, useWindowDimensions } from 'react-native';
import {
  createBottomTabNavigator,
  BottomTabBar,
  BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { HomeScreen } from '../screens/HomeScreen';
import { SearchScreen } from '../screens/SearchScreen';
import { LibraryScreen } from '../screens/LibraryScreen';
import { PlaylistDetailScreen } from '../screens/PlaylistDetailScreen';
import { MiniPlayer } from '../components/MiniPlayer';
import { FullScreenPlayer } from '../components/FullScreenPlayer';
import { DesktopShell } from '../components/desktop/DesktopShell';
import { TrackActionModal } from '../components/TrackActionModal';
import { useModalStore } from '../store/modalStore';
import { usePlayerStore } from '../store/playerStore';
import { formatDocumentTitleForTrack } from '../services/webMediaSession';
import { Home, Search, Library } from 'lucide-react-native';
import { NotificationService } from '../services/notificationService';
import { DownloadService } from '../services/downloadService';
import { colors } from '../theme/theme';

const Tab = createBottomTabNavigator();
const HomeStack = createNativeStackNavigator();
const SearchStack = createNativeStackNavigator();
const LibraryStack = createNativeStackNavigator();

const dokaDarkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bgPrimary,
    card: colors.bgSecondary,
    border: colors.borderSubtle,
    text: colors.textPrimary,
  },
};

const stackScreenOptions = {
  headerShown: false,
  animation: (Platform.OS === 'android' ? 'fade_from_bottom' : 'slide_from_right') as any,
  animationDuration: 180,
  contentStyle: { backgroundColor: colors.bgPrimary },
};

function HomeStackNavigator() {
  return (
    <HomeStack.Navigator screenOptions={stackScreenOptions}>
      <HomeStack.Screen name="HomeScreen" component={HomeScreen} />
      <HomeStack.Screen name="PlaylistDetail" component={PlaylistDetailScreen} />
    </HomeStack.Navigator>
  );
}

function SearchStackNavigator() {
  return (
    <SearchStack.Navigator screenOptions={stackScreenOptions}>
      <SearchStack.Screen name="SearchScreen" component={SearchScreen} />
      <SearchStack.Screen name="PlaylistDetail" component={PlaylistDetailScreen} />
    </SearchStack.Navigator>
  );
}

function LibraryStackNavigator() {
  return (
    <LibraryStack.Navigator screenOptions={stackScreenOptions}>
      <LibraryStack.Screen name="LibraryScreen" component={LibraryScreen} />
      <LibraryStack.Screen name="PlaylistDetail" component={PlaylistDetailScreen} />
    </LibraryStack.Navigator>
  );
}

function CustomTabBar(props: BottomTabBarProps) {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;
  const [isKeyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'android' ? 'keyboardDidShow' : 'keyboardWillShow',
      () => setKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'android' ? 'keyboardDidHide' : 'keyboardWillHide',
      () => setKeyboardVisible(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Hide mobile bottom tab bar and floating mini player completely on desktop
  if (isDesktop || isKeyboardVisible) {
    return null;
  }

  return (
    <View style={styles.staticBottomDock}>
      <MiniPlayer />
      <BottomTabBar {...props} />
    </View>
  );
}

function TabNavigator() {
  return (
    <Tab.Navigator
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: '#0C100E',
          borderTopColor: colors.borderSubtle,
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 84 : 64,
          paddingBottom: Platform.OS === 'ios' ? 24 : 10,
          paddingTop: 8,
          elevation: 16,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          letterSpacing: 0.2,
          marginTop: 2,
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeStackNavigator}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <Home size={22} color={color} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
      />
      <Tab.Screen
        name="Search"
        component={SearchStackNavigator}
        options={{
          tabBarLabel: 'Search',
          tabBarIcon: ({ color, focused }) => (
            <Search size={22} color={color} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
      />
      <Tab.Screen
        name="Your Library"
        component={LibraryStackNavigator}
        options={{
          tabBarLabel: 'Library',
          tabBarIcon: ({ color, focused }) => (
            <Library size={22} color={color} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

// Only mount FullScreenPlayer once user actually opens it (keeps startup fast & avoids hidden background work)
const FullScreenPlayerHost: React.FC = () => {
  const isFullScreen = usePlayerStore((s) => s.isFullScreen);
  const [hasMountedOnce, setHasMountedOnce] = useState(false);

  useEffect(() => {
    if (isFullScreen && !hasMountedOnce) {
      setHasMountedOnce(true);
    }
  }, [isFullScreen, hasMountedOnce]);

  if (!hasMountedOnce && !isFullScreen) return null;
  return <FullScreenPlayer />;
};

export const AppNavigator: React.FC = () => {
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 768;
  const [currentRoute, setCurrentRoute] = useState('Home');
  const [currentPlaylistId, setCurrentPlaylistId] = useState<string | undefined>(undefined);
  const navigationRef = useRef<any>(null);

  const {
    isTrackModalVisible,
    selectedTrack,
    playlistId,
    onTrackRemoved,
    closeTrackModal,
  } = useModalStore();

  useEffect(() => {
    // Initialize Download service & wipe legacy notifications
    DownloadService.init();
    NotificationService.dismiss().catch(() => {});
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const styleId = 'doka-web-scrollbars';
    if (document.getElementById(styleId)) return;
    const styleEl = document.createElement('style');
    styleEl.id = styleId;
    styleEl.textContent = `
      html, body, #root {
        height: 100%;
        overflow: hidden;
      }
      * {
        scrollbar-width: thin;
        scrollbar-color: rgba(255, 255, 255, 0.22) transparent;
      }
      *::-webkit-scrollbar {
        width: 8px;
        height: 8px;
      }
      *::-webkit-scrollbar-track {
        background: transparent;
      }
      *::-webkit-scrollbar-thumb {
        background: rgba(255, 255, 255, 0.22);
        border-radius: 999px;
      }
      *::-webkit-scrollbar-thumb:hover {
        background: rgba(25, 198, 106, 0.55);
      }
    `;
    document.head.appendChild(styleEl);
  }, []);

  const handleStateChange = () => {
    if (navigationRef.current) {
      const route = navigationRef.current.getCurrentRoute();
      if (route) {
        setCurrentRoute(route.name);
        setCurrentPlaylistId(route.params?.playlistId);
      }
    }
  };

  return (
    <View style={styles.container}>
      <NavigationContainer
        ref={navigationRef}
        theme={dokaDarkTheme}
        onStateChange={handleStateChange}
        documentTitle={{
          formatter: () => formatDocumentTitleForTrack(usePlayerStore.getState().currentTrack),
        }}
      >
        {isDesktop ? (
          <DesktopShell
            activeRoute={currentRoute}
            activePlaylistId={currentPlaylistId}
            onImportSuccess={(newPlaylist) => {
              try {
                navigationRef.current?.navigate('Home', {
                  screen: 'PlaylistDetail',
                  params: { playlistId: newPlaylist._id },
                });
              } catch {}
            }}
          >
            <TabNavigator />
          </DesktopShell>
        ) : (
          <TabNavigator />
        )}
        {/* Lazy-mounted Full-Screen Modal Player */}
        <FullScreenPlayerHost />
        {/* Shared Global Track Action & Sleep Timer Modal */}
        <TrackActionModal
          visible={isTrackModalVisible}
          track={selectedTrack}
          playlistId={playlistId}
          onClose={closeTrackModal}
          onTrackRemovedFromPlaylist={onTrackRemoved}
        />
      </NavigationContainer>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    backgroundColor: colors.bgPrimary,
    ...(Platform.OS === 'web' ? ({ height: '100%', overflow: 'hidden' } as any) : null),
  },
  staticBottomDock: {
    backgroundColor: '#0C100E',
  },
});
