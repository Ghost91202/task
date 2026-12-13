import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';
import type { ChatWallpaperStyle } from '../../types/messaging';

interface ChatWallpaperBackdropProps {
  styleMode: ChatWallpaperStyle;
  accentColor: string;
  baseBackground: string;
}

/**
 * Distinct 7ask Sage Flow canvas backdrop (never duplicates WhatsApp doodle tiles).
 */
export function ChatWallpaperBackdrop({
  styleMode,
  accentColor,
  baseBackground,
}: ChatWallpaperBackdropProps) {
  if (styleMode === 'default') {
    return <View style={[StyleSheet.absoluteFill, { backgroundColor: baseBackground }]} pointerEvents="none" />;
  }

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: baseBackground }]} pointerEvents="none">
      <Svg width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
        {styleMode === 'sage_flow' && (
          <>
            <Circle cx="88%" cy="14%" r="160" stroke={accentColor} strokeOpacity={0.09} strokeWidth="1.5" fill="none" />
            <Circle cx="88%" cy="14%" r="115" stroke={accentColor} strokeOpacity={0.06} strokeWidth="1" fill="none" />
            <Path
              d="M -20 420 Q 140 340 280 420 T 520 390"
              stroke={accentColor}
              strokeOpacity={0.08}
              strokeWidth="2"
              fill="none"
            />
            <Path
              d="M -20 470 Q 160 395 300 470 T 540 445"
              stroke={accentColor}
              strokeOpacity={0.05}
              strokeWidth="1.5"
              fill="none"
            />
          </>
        )}

        {styleMode === 'midnight_grid' && (
          <>
            <Defs>
              <Pattern id="dot-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                <Circle cx="2" cy="2" r="1.1" fill={accentColor} fillOpacity={0.14} />
              </Pattern>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#dot-grid)" />
          </>
        )}

        {styleMode === 'deep_moss' && (
          <>
            <Circle cx="15%" cy="82%" r="190" fill={accentColor} fillOpacity={0.06} />
            <Circle cx="85%" cy="20%" r="140" fill={accentColor} fillOpacity={0.05} />
          </>
        )}

        {styleMode === 'quiet_paper' && (
          <Path
            d="M 0 180 C 120 150 240 210 420 165"
            stroke={accentColor}
            strokeOpacity={0.08}
            strokeWidth="1.5"
            fill="none"
          />
        )}
      </Svg>
    </View>
  );
}
