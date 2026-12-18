import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getAppIcon } from '../../modules/digital-wellbeing';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius } from '../../theme/spacing';

const iconUriCache = new Map<string, string | null>();

export function clearAppIconCache() {
  iconUriCache.clear();
}

interface AppIconProps {
  packageName: string;
  size?: number;
}

export const AppIcon = React.memo(function AppIcon({ packageName, size = 38 }: AppIconProps) {
  const { colors } = useSettingsStore();
  const [uri, setUri] = useState<string | null>(() => iconUriCache.get(packageName) ?? null);

  useEffect(() => {
    if (iconUriCache.has(packageName)) {
      setUri(iconUriCache.get(packageName) ?? null);
      return;
    }
    let active = true;
    void getAppIcon(packageName)
      .then((next) => {
        iconUriCache.set(packageName, next);
        if (active) setUri(next);
      })
      .catch(() => {
        iconUriCache.set(packageName, null);
      });
    return () => {
      active = false;
    };
  }, [packageName]);

  const radius = Math.max(BorderRadius.md, Math.round(size * 0.24));

  if (uri) {
    return (
      <Image
        source={{ uri }}
        accessibilityIgnoresInvertColors
        style={{ width: size, height: size, borderRadius: radius }}
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: colors.surfaceSecondary,
          borderColor: colors.borderSubtle,
        },
      ]}
    >
      <Ionicons name="apps-outline" size={Math.round(size * 0.52)} color={colors.textSecondary} />
    </View>
  );
});

const styles = StyleSheet.create({
  fallback: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
