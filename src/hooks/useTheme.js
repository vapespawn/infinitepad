/**
 * useTheme.js
 * React hook wrapping themeStore subscription.
 */

import { useState, useEffect } from 'react';
import * as themeStore from '../stores/themeStore';

export default function useTheme() {
  const [state, setState] = useState(() => ({
    themeMode: themeStore.getThemeMode(),
    resolvedTheme: themeStore.getResolvedTheme(),
  }));

  useEffect(() => {
    const unsub = themeStore.subscribe(() => {
      setState({
        themeMode: themeStore.getThemeMode(),
        resolvedTheme: themeStore.getResolvedTheme(),
      });
    });
    return unsub;
  }, []);

  return state;
}
