import React, { useEffect } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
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
import { Home, Search, Library } from 'lucide-react-native';
import { NotificationService } from '../services/notificationService';
import { DownloadService } from '../services/downloadService';
import { usePlayerStore } from '../store/playerStore';

const Tab = createBottomTabNavigator();
const HomeStack = createNativeStackNavigator();
const SearchStack = createNativeStackNavigator();
const LibraryStack = createNativeStackNavigator();

const dokaDarkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: '#0a0a0a',
    card: '#121212',
    border: '#1e1e1e',
    text: '#ffffff',
  },
};

function HomeStackNavigator() {
  return (
    <HomeStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#0a0a0a' },
      }}
    >
      <HomeStack.Screen name="HomeScreen" component={HomeScreen} />
      <HomeStack.Screen name="PlaylistDetail" component={PlaylistDetailScreen} />
    </HomeStack.Navigator>
  );
}

function SearchStackNavigator() {
  return (
    <SearchStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#0a0a0a' },
      }}
    >
      <SearchStack.Screen name="SearchScreen" component={SearchScreen} />
      <SearchStack.Screen name="PlaylistDetail" component={PlaylistDetailScreen} />
    </SearchStack.Navigator>
  );
}

function LibraryStackNavigator() {
  return (
    <LibraryStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#0a0a0a' },
      }}
    >
      <LibraryStack.Screen name="LibraryScreen" component={LibraryScreen} />
      <LibraryStack.Screen name="PlaylistDetail" component={PlaylistDetailScreen} />
    </LibraryStack.Navigator>
  );
}

function CustomTabBar(props: BottomTabBarProps) {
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
          backgroundColor: '#0f0f0f',
          borderTopColor: '#1e1e1e',
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 84 : 62,
          paddingBottom: Platform.OS === 'ios' ? 24 : 8,
          paddingTop: 8,
          elevation: 12,
        },
        tabBarActiveTintColor: '#1DB954',
        tabBarInactiveTintColor: '#8E8E93',
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          letterSpacing: 0.2,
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

export const AppNavigator: React.FC = () => {
  useEffect(() => {
    // Initialize Download and Notification engines on app launch
    DownloadService.init();
    NotificationService.init();

    NotificationService.setHandlers({
      onPlayPause: () => usePlayerStore.getState().togglePlayPause(),
      onNext: () => usePlayerStore.getState().nextTrack(),
      onPrevious: () => usePlayerStore.getState().previousTrack(),
      onOpen: () => usePlayerStore.getState().setFullScreen(true),
    });
  }, []);

  return (
    <View style={styles.container}>
      <NavigationContainer theme={dokaDarkTheme}>
        <TabNavigator />
        {/* Full-Screen Modal Player */}
        <FullScreenPlayer />
      </NavigationContainer>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  staticBottomDock: {
    backgroundColor: '#0f0f0f',
  },
});
