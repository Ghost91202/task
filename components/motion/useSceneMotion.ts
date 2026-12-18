import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from 'expo-router';
import { useSettingsStore } from '../../stores/settingsStore';

export function useSceneMotion() {
  const focused = useIsFocused();
  const disabled = useSettingsStore(s => s.reducedMotion || s.systemReducedMotion || s.experienceMode === 'minimal' || s.experienceMode === 'professional');
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => sub.remove();
  }, []);
  return focused && foreground && !disabled;
}
