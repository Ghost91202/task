import React, { useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppText as Text } from './AppText';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius } from '../../theme/spacing';

interface AvatarProps {
  name?: string | null;
  uri?: string | null;
  size?: number;
  isStudying?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const Avatar: React.FC<AvatarProps> = ( {
  name,
  uri,
  size = 40,
  isStudying = false,
  style,
} ) => {
  const { colors } = useSettingsStore();
  const [ imageError, setImageError ] = useState( false );
  const initial = ( name?.trim().charAt( 0 ) || 'S' ).toUpperCase();
  const hasRemote = Boolean( uri && uri.startsWith( 'https://' ) && !imageError );

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: BorderRadius.full,
          backgroundColor: colors.accentLight,
          borderColor: isStudying ? colors.accent : 'transparent',
          borderWidth: isStudying ? 2 : 0,
        },
        style,
      ]}
      accessibilityLabel={name ? `${ name } avatar` : 'User avatar'}
    >
      {hasRemote ? (
        <Image
          source={{ uri: uri! }}
          onError={() => setImageError( true )}
          style={{
            width: isStudying ? size - 4 : size,
            height: isStudying ? size - 4 : size,
            borderRadius: BorderRadius.full,
          }}
        />
      ) : (
        <Text
          style={{
            color: colors.accent,
            fontSize: Math.max( 12, Math.round( size * 0.4 ) ),
            fontWeight: '700',
          }}
        >
          {initial}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create( {
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
} );
