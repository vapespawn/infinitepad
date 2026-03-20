/**
 * usePremium.js
 * React hook wrapping premiumStore subscription.
 */

import { useState, useEffect } from 'react';
import * as premiumStore from '../stores/premiumStore';

export default function usePremium() {
  const [premium, setPremium] = useState(() => premiumStore.isPremium());

  useEffect(() => {
    const unsub = premiumStore.subscribe(() => {
      setPremium(premiumStore.isPremium());
    });
    return unsub;
  }, []);

  return premium;
}
