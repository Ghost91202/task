import {AppText as Text} from './AppText';
import React from 'react';
import {
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  type ViewStyle,
  type TextStyle,
  type StyleProp,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSettingsStore } from '../../stores/settingsStore';
import { getMotionConfig } from '../../theme/motion';
import { Typography } from '../../theme/typography';
import { BorderRadius, Spacing } from '../../theme/spacing';

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ( {
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  style,
  textStyle,
  icon,
} ) => {
  const { colors, hapticsEnabled, motionProfile, reducedMotion, systemReducedMotion } = useSettingsStore();
  const skipMotion = reducedMotion || systemReducedMotion;
  const motionCfg = getMotionConfig( motionProfile, skipMotion );
  const [ pressed, setPressed ] = React.useState( false );
  const scale = useSharedValue( 1 );

  React.useEffect( () => {
    if ( skipMotion ) {
      scale.value = 1;
      return;
    }
    scale.value = withSpring( pressed && !disabled && !loading ? 0.96 : 1, {
      damping: motionCfg.springDamping,
      stiffness: motionCfg.springStiffness,
    } );
  }, [ pressed, skipMotion, disabled, loading, motionCfg.springDamping, motionCfg.springStiffness, scale ] );

  const pressStyle = useAnimatedStyle( () => ( {
    transform: [ { scale: scale.value } ],
  } ) );

  const handlePress = () => {
    if ( disabled || loading ) return;
    if ( hapticsEnabled ) {
      Haptics.impactAsync( Haptics.ImpactFeedbackStyle.Light ).catch( () => { } );
    }
    onPress();
  };

  const getContainerStyle = (): ViewStyle => {
    switch ( variant ) {
      case 'primary':
        return {
          backgroundColor: colors.accent,
          borderWidth: 0,
        };
      case 'secondary':
        return {
          backgroundColor: colors.surfaceSecondary,
          borderWidth: 0,
        };
      case 'outline':
        return {
          backgroundColor: 'transparent',
          borderWidth: 1,
          borderColor: colors.border,
        };
      case 'ghost':
        return {
          backgroundColor: 'transparent',
          borderWidth: 0,
        };
      case 'danger':
        return {
          backgroundColor: colors.dangerLight,
          borderWidth: 1,
          borderColor: colors.danger,
        };
    }
  };

  const getTextColor = (): string => {
    switch ( variant ) {
      case 'primary':
        return colors.onAccent;
      case 'secondary':
        return colors.text;
      case 'outline':
        return colors.text;
      case 'ghost':
        return colors.accent;
      case 'danger':
        return colors.danger;
    }
  };

  const getHeight = (): number => {
    switch ( size ) {
      case 'sm':
        return 44;
      case 'md':
        return 48;
      case 'lg':
        return 54;
    }
  };

  const getPaddingHorizontal = (): number => {
    switch ( size ) {
      case 'sm':
        return Spacing.md;
      case 'md':
        return Spacing.lg;
      case 'lg':
        return Spacing.xl;
    }
  };

  const getFontSize = (): number => {
    switch ( size ) {
      case 'sm':
        return Typography.fontSize.sm;
      case 'md':
        return Typography.fontSize.base;
      case 'lg':
        return Typography.fontSize.md;
    }
  };

  return (
    <AnimatedTouchable
      activeOpacity={0.85}
      onPressIn={() => setPressed( true )}
      onPressOut={() => setPressed( false )}
      onPress={handlePress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[
        styles.base,
        getContainerStyle(),
        {
          minHeight: getHeight(),
          paddingVertical: 6,
          paddingHorizontal: getPaddingHorizontal(),
          opacity: disabled ? 0.45 : 1,
        },
        pressStyle,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={getTextColor()} size="small" />
      ) : (
        <>
          {icon && <>{icon}</>}
          <Text
            style={[
              styles.text,
              {
                color: getTextColor(),
                fontSize: getFontSize(),
                marginLeft: icon ? Spacing.sm : 0,
              },
              textStyle,
            ]}
          >
            {title}
          </Text>
        </>
      )}
    </AnimatedTouchable>
  );
};

const styles = StyleSheet.create( {
  base: {
    borderRadius: BorderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontWeight: '600',
    letterSpacing: Typography.letterSpacing.wide,
  },
} );
