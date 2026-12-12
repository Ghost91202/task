import React from 'react';
import { StyleSheet, Text, type TextProps } from 'react-native';
import { useSettingsStore } from '../../stores/settingsStore';

export interface AppTextProps extends TextProps {
  tabularNums?: boolean;
}

export function AppText( { style, tabularNums, ...props }: AppTextProps ) {
  const size = useSettingsStore( ( state ) => state.textSize );
  const scale = size === 'large' ? 1.22 : size === 'small' ? 0.92 : 1;
  const flat = scale === 1 ? undefined : StyleSheet.flatten( style );
  const scaledStyle = scale === 1
    ? undefined
    : {
      fontSize: Math.round( ( flat?.fontSize ?? 14 ) * scale ),
      ...( flat?.lineHeight ? { lineHeight: Math.round( flat.lineHeight * scale ) } : {} ),
    };
  const tabularStyle = tabularNums ? { fontVariant: [ 'tabular-nums' as const ] } : undefined;

  return (
    <Text
      maxFontSizeMultiplier={1.45}
      {...props}
      style={[ style, scaledStyle, tabularStyle ]}
    />
  );
}
