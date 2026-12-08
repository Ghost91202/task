import React from 'react';
import {StyleSheet, Text, type TextProps} from 'react-native';
import {useSettingsStore} from '../../stores/settingsStore';

export function AppText({style, ...props}: TextProps) {
  const size = useSettingsStore(state => state.textSize);
  if (size === 'normal') return <Text {...props} style={style} />;
  const scale = size === 'large' ? 1.18 : 0.92;
  const flat = StyleSheet.flatten(style);
  const fontSize = Math.round((flat?.fontSize ?? 14) * scale);
  const lineHeight = flat?.lineHeight ? Math.round(flat.lineHeight * scale) : undefined;
  return <Text {...props} style={[style, {fontSize}, lineHeight ? {lineHeight} : undefined]} />;
}
