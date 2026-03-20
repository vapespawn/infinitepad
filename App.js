import 'react-native-gesture-handler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useState, useEffect } from 'react';
import HomeScreen from './src/screens/HomeScreen';
import InfiniteCanvas from './src/screens/InfiniteCanvas';
import * as canvasStore from './src/stores/canvasStore';
import * as premiumStore from './src/stores/premiumStore';
import * as themeStore from './src/stores/themeStore';
import { CANVAS_BG } from './src/config/theme';

export default function App() {
  const [screen, setScreen] = useState('loading'); // 'loading' | 'home' | 'canvas'

  useEffect(() => {
    Promise.all([canvasStore.loadFromStorage(), premiumStore.loadPremiumState(), themeStore.loadThemeState()]).then(() => {
      const list = canvasStore.getCanvasList();
      if (list.length === 1 && canvasStore.getActiveId()) {
        // Single canvas — go straight to canvas
        setScreen('canvas');
      } else {
        setScreen('home');
      }
    });
  }, []);

  if (screen === 'loading') return <View style={styles.root} />;

  if (screen === 'home') {
    return (
      <GestureHandlerRootView style={styles.root}>
        <StatusBar style="dark" />
        <HomeScreen onOpenCanvas={() => setScreen('canvas')} />
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <StatusBar style="dark" hidden />
      <InfiniteCanvas onGoHome={() => setScreen('home')} />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: CANVAS_BG },
});
