import React, { useEffect, useId, useState } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Shadows } from '../../theme/shadows';

export type FlowCardVariant = 'wave' | 'orbit' | 'contour' | 'horizon' | 'aurora' | 'minimal';

interface FlowCardProps {
  children: React.ReactNode;
  variant?: FlowCardVariant;
  radius?: 'standard' | 'hero';
  accentColor?: string;
  animated?: boolean;
  style?: StyleProp<ViewStyle>;
  decorationOpacity?: number;
}

export function FlowCard( {
  children,
  variant = 'wave',
  radius = 'hero',
  accentColor,
  animated = false,
  style,
  decorationOpacity = 0.22,
}: FlowCardProps ) {
  const { colors, reducedMotion, systemReducedMotion } = useSettingsStore();
  const isReduced = reducedMotion || systemReducedMotion;
  const decorOpacity = isReduced ? decorationOpacity * 0.72 : decorationOpacity;
  const tone = accentColor ?? colors.accent;
  const reactId = useId();
  const gradId = `fc_${ variant }_${ reactId.replace( /[^a-zA-Z0-9_]/g, '' ) }`;
  const [ fade ] = useState( () => new Animated.Value( animated && !isReduced ? 0.92 : 1 ) );

  useEffect( () => {
    if ( !animated || isReduced ) return;
    Animated.timing( fade, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    } ).start();
  }, [ animated, fade, isReduced ] );

  const borderRadius = radius === 'standard' ? BorderRadius.lg : BorderRadius.xl;

  return (
    <Animated.View
      style={[
        styles.card,
        {
          borderRadius,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          shadowColor: colors.shadow,
          opacity: fade,
          ...( Shadows.md ?? {} ),
        },
        style,
      ]}
    >
      {variant !== 'minimal' && (
        <View pointerEvents="none" style={styles.decor}>
          <Svg width="100%" height="100%" viewBox="0 0 360 180" preserveAspectRatio="xMaxYMid slice">
            <Defs>
              <LinearGradient id={`${ gradId }_bg`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor={tone} stopOpacity={decorOpacity * 0.16} />
                <Stop offset="100%" stopColor={colors.accentMuted} stopOpacity={0} />
              </LinearGradient>
              <RadialGradient id={`${ gradId }_rad`} cx="82%" cy="22%" r="60%">
                <Stop offset="0%" stopColor={tone} stopOpacity={decorOpacity * 0.95} />
                <Stop offset="70%" stopColor={tone} stopOpacity={decorOpacity * 0.25} />
                <Stop offset="100%" stopColor={tone} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="360" height="180" fill={`url(#${ gradId }_bg)`} />

            {variant === 'orbit' && (
              <>
                <Circle cx="304" cy="34" r="96" fill={`url(#${ gradId }_rad)`} />
                <Circle cx="304" cy="34" r="76" fill="none" stroke={tone} strokeOpacity={decorOpacity * 1.15} strokeWidth="1.4" />
                <Circle cx="304" cy="34" r="48" fill="none" stroke={colors.accentMuted} strokeOpacity={decorOpacity} strokeWidth="1" />
                <Circle cx="304" cy="34" r="22" fill="none" stroke={tone} strokeOpacity={decorOpacity * 0.7} strokeWidth="0.8" />
                <Circle cx="242" cy="78" r="3.5" fill={tone} fillOpacity={Math.min( 0.85, decorOpacity * 2.1 )} />
                <Circle cx="322" cy="18" r="5" fill={tone} fillOpacity={Math.min( 0.85, decorOpacity * 2.2 )} />
              </>
            )}

            {variant === 'wave' && (
              <>
                <Path
                  d="M 140 180 C 195 118, 275 152, 368 62 L 368 190 L 140 190 Z"
                  fill={tone}
                  fillOpacity={decorOpacity * 0.55}
                />
                <Path
                  d="M 105 180 C 185 135, 255 135, 364 38"
                  fill="none"
                  stroke={tone}
                  strokeOpacity={decorOpacity * 1.25}
                  strokeWidth="1.8"
                />
                <Path
                  d="M 175 180 C 235 150, 290 155, 368 92"
                  fill="none"
                  stroke={colors.accentMuted}
                  strokeOpacity={decorOpacity * 0.9}
                  strokeWidth="1.1"
                />
              </>
            )}

            {variant === 'aurora' && (
              <>
                <Circle cx="296" cy="38" r="105" fill={`url(#${ gradId }_rad)`} />
                <Path
                  d="M 160 180 C 210 112, 275 134, 366 44 L 366 190 Z"
                  fill={tone}
                  fillOpacity={decorOpacity * 0.42}
                />
                <Path
                  d="M 190 176 C 244 102, 296 110, 366 18"
                  fill="none"
                  stroke={tone}
                  strokeOpacity={decorOpacity * 1.15}
                  strokeWidth="1.6"
                />
              </>
            )}

            {variant === 'contour' && (
              <>
                <Path
                  d="M 205 184 C 175 148, 246 122, 218 88 C 190 56, 276 42, 258 4"
                  fill="none"
                  stroke={tone}
                  strokeOpacity={decorOpacity * 1.15}
                  strokeWidth="1.4"
                />
                <Path
                  d="M 238 184 C 206 146, 280 118, 250 82 C 222 46, 314 34, 294 -4"
                  fill="none"
                  stroke={colors.accentMuted}
                  strokeOpacity={decorOpacity}
                  strokeWidth="1"
                />
                <Path
                  d="M 272 184 C 242 148, 314 114, 286 78 C 260 44, 344 28, 330 -4"
                  fill="none"
                  stroke={tone}
                  strokeOpacity={decorOpacity * 0.65}
                  strokeWidth="0.9"
                />
              </>
            )}

            {variant === 'horizon' && (
              <>
                <Circle cx="290" cy="48" r="88" fill={`url(#${ gradId }_rad)`} />
                <Path
                  d="M 110 150 C 190 114, 260 116, 360 66"
                  fill="none"
                  stroke={tone}
                  strokeOpacity={decorOpacity * 1.25}
                  strokeWidth="1.8"
                />
                <Path
                  d="M 135 166 C 215 130, 285 132, 368 86"
                  fill="none"
                  stroke={colors.accentMuted}
                  strokeOpacity={decorOpacity * 0.85}
                  strokeWidth="1.1"
                />
              </>
            )}
          </Svg>
        </View>
      )}
      <View style={styles.content}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create( {
  card: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  decor: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  content: {
    padding: Spacing.base,
  },
} );
