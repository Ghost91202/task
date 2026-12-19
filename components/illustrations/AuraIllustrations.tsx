import React, { useId } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

interface BaseProps {
  width?: number | string;
  height?: number;
  style?: StyleProp<ViewStyle>;
  accent?: string;
  secondary?: string;
  highlight?: string;
  surface?: string;
  ink?: string;
}

/**
 * Editorial botanical horizon illustration for Onboarding & Today header accents.
 */
export function AuraWelcomeScene({
  width = '100%',
  height = 176,
  accent = '#192C26',
  secondary = '#B5C9B7',
  highlight = '#D8B477',
  surface = '#ECECE2',
  style,
}: BaseProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={[{ width: width as number | `${number}%`, height, overflow: 'hidden', borderRadius: 28 }, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 360 180" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id={`sky_${uid}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={surface} stopOpacity="1" />
            <Stop offset="100%" stopColor={secondary} stopOpacity="0.48" />
          </LinearGradient>
          <RadialGradient id={`sun_${uid}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={highlight} stopOpacity="0.95" />
            <Stop offset="65%" stopColor={highlight} stopOpacity="0.32" />
            <Stop offset="100%" stopColor={highlight} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="360" height="180" fill={`url(#sky_${uid})`} />
        <Circle cx="248" cy="58" r="68" fill={`url(#sun_${uid})`} />
        <Circle cx="248" cy="58" r="24" fill={highlight} opacity="0.92" />
        {/* Soft distant ridge */}
        <Path
          d="M0 128 C64 82, 134 94, 198 118 C258 140, 310 92, 360 108 L360 180 L0 180 Z"
          fill={secondary}
          opacity="0.7"
        />
        {/* Mid hill */}
        <Path
          d="M0 144 C82 110, 152 138, 224 126 C286 116, 324 134, 360 124 L360 180 L0 180 Z"
          fill={accent}
          opacity="0.22"
        />
        {/* Foreground calm contour */}
        <Path
          d="M0 154 C96 140, 180 162, 268 146 C314 138, 340 144, 360 142 L360 180 L0 180 Z"
          fill={accent}
          opacity="0.92"
        />
        {/* Minimal botanical arch left */}
        <Path d="M62 152 Q58 104 72 72" stroke={accent} strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.8" />
        <Ellipse cx="58" cy="116" rx="14" ry="6" fill={secondary} transform="rotate(-32 58 116)" opacity="0.92" />
        <Ellipse cx="78" cy="100" rx="13" ry="5.5" fill={accent} transform="rotate(28 78 100)" opacity="0.45" />
        <Ellipse cx="68" cy="82" rx="11" ry="4.8" fill={highlight} transform="rotate(-18 68 82)" opacity="0.88" />
        {/* Delicate orbital focus line */}
        <Path d="M128 38 C162 24, 210 26, 248 58" stroke={accent} strokeWidth="1.2" strokeDasharray="3 5" fill="none" opacity="0.32" />
        <Circle cx="128" cy="38" r="3" fill={accent} opacity="0.45" />
      </Svg>
    </View>
  );
}

/**
 * Editorial sunrise horizon strip for Growth story header.
 */
export function AuraGrowthHorizon({
  width = '100%',
  height = 96,
  accent = '#192C26',
  secondary = '#B5C9B7',
  highlight = '#D8B477',
  surface = '#ECECE2',
  style,
}: BaseProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={[{ width: width as number | `${number}%`, height, overflow: 'hidden', borderRadius: 24 }, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 360 100" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id={`gh_${uid}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={surface} stopOpacity="1" />
            <Stop offset="100%" stopColor={secondary} stopOpacity="0.45" />
          </LinearGradient>
        </Defs>
        <Rect width="360" height="100" fill={`url(#gh_${uid})`} />
        <Circle cx="292" cy="34" r="22" fill={highlight} opacity="0.38" />
        <Circle cx="292" cy="34" r="10" fill={highlight} opacity="0.88" />
        <Path d="M0 78 Q88 38 180 62 T360 36 L360 100 L0 100 Z" fill={secondary} opacity="0.55" />
        <Path d="M0 86 Q110 56 218 74 T360 54 L360 100 L0 100 Z" fill={accent} opacity="0.88" />
        {/* Growth curve */}
        <Path d="M22 76 C92 68, 152 44, 214 48 C258 51, 294 26, 336 22" stroke={highlight} strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <Circle cx="214" cy="48" r="3.5" fill={highlight} />
        <Circle cx="336" cy="22" r="4.5" fill={accent} />
      </Svg>
    </View>
  );
}

/**
 * Calm organic backdrop behind the Focus timer ring.
 */
export function AuraFocusHalo({
  size = 280,
  accent = '#192C26',
  secondary = '#B5C9B7',
  highlight = '#D8B477',
  active = false,
}: {
  size?: number;
  accent?: string;
  secondary?: string;
  highlight?: string;
  active?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 280 280"
      style={{ position: 'absolute' }}
      pointerEvents="none"
    >
      <Defs>
        <RadialGradient id={`fh_${uid}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor={active ? secondary : highlight} stopOpacity={active ? '0.26' : '0.16'} />
          <Stop offset="62%" stopColor={secondary} stopOpacity={active ? '0.12' : '0.06'} />
          <Stop offset="100%" stopColor={accent} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx="140" cy="140" r="136" fill={`url(#fh_${uid})`} />
      <Circle
        cx="140"
        cy="140"
        r="128"
        fill="none"
        stroke={accent}
        strokeOpacity={active ? 0.14 : 0.08}
        strokeWidth="1"
        strokeDasharray="2 7"
      />
      <Path
        d="M36 140 A104 104 0 0 1 140 36"
        fill="none"
        stroke={highlight}
        strokeOpacity={active ? 0.45 : 0.25}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/**
 * Distinct miniature geometric artwork for each Subject tile so Study feels editorial, not repetitive.
 */
export function AuraSubjectEmblem({
  index = 0,
  color = '#192C26',
  secondary = '#B5C9B7',
  size = 44,
}: {
  index?: number;
  color?: string;
  secondary?: string;
  size?: number;
}) {
  const variant = Math.abs(index) % 4;
  return (
    <Svg width={size} height={size} viewBox="0 0 44 44">
      <Rect width="44" height="44" rx="14" fill={color} opacity="0.12" />
      {variant === 0 && (
        <>
          <Circle cx="22" cy="22" r="10" fill={color} opacity="0.22" />
          <Path d="M12 28 C16 14, 28 14, 32 28" stroke={color} strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <Circle cx="22" cy="18" r="3.2" fill={color} />
        </>
      )}
      {variant === 1 && (
        <>
          <Rect x="11" y="13" width="12" height="18" rx="4" fill={color} opacity="0.72" />
          <Rect x="21" y="17" width="12" height="14" rx="4" fill={secondary} opacity="0.92" />
          <Circle cx="27" cy="12" r="3" fill={color} opacity="0.5" />
        </>
      )}
      {variant === 2 && (
        <>
          <Path d="M22 10 L33 28 L11 28 Z" fill={color} opacity="0.22" />
          <Path d="M22 13 L30 27 L14 27 Z" stroke={color} strokeWidth="2.2" fill="none" strokeLinejoin="round" />
          <Circle cx="22" cy="23" r="2.6" fill={color} />
        </>
      )}
      {variant === 3 && (
        <>
          <Ellipse cx="22" cy="22" rx="12" ry="6.5" stroke={color} strokeWidth="2" fill="none" transform="rotate(-30 22 22)" />
          <Ellipse cx="22" cy="22" rx="12" ry="6.5" stroke={color} strokeWidth="1.4" fill="none" opacity="0.45" transform="rotate(30 22 22)" />
          <Circle cx="22" cy="22" r="3.4" fill={color} />
        </>
      )}
    </Svg>
  );
}

/**
 * Minimal calm botanical sprig for empty states across Plan, Study, and Growth.
 */
export function AuraEmptySprig({
  size = 76,
  accent = '#192C26',
  secondary = '#B5C9B7',
  highlight = '#D8B477',
}: {
  size?: number;
  accent?: string;
  secondary?: string;
  highlight?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      <Circle cx="40" cy="40" r="32" fill={secondary} opacity="0.26" />
      <Circle cx="52" cy="26" r="6" fill={highlight} opacity="0.65" />
      <Path d="M40 62 Q38 40 44 22" stroke={accent} strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.72" />
      <Ellipse cx="30" cy="44" rx="10" ry="4.5" fill={secondary} transform="rotate(-28 30 44)" />
      <Ellipse cx="49" cy="36" rx="9" ry="4" fill={accent} opacity="0.34" transform="rotate(24 49 36)" />
      <Ellipse cx="42" cy="24" rx="7" ry="3.5" fill={highlight} transform="rotate(-14 42 24)" opacity="0.88" />
    </Svg>
  );
}
