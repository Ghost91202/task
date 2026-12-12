import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Chip } from '../ui/Chip';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  CONTINENT_RINGS,
  getCityCoords,
  getCountryCoords,
} from '../../utils/worldGlobeMath';
import { BorderRadius, Spacing } from '../../theme/spacing';

interface FocusWorldMapProps {
  countries: {
    country: string;
    active_users: number;
    active_rooms?: number;
    available_rooms?: number;
  }[];
  cities?: {
    country: string;
    city: string;
    active_users: number;
    available_rooms?: number;
    active_rooms?: number;
  }[];
  selectedCountry: string | null;
  onSelectCountry: ( country: string | null ) => void;
}

const WIDTH = 340;
const HEIGHT = 210;

function toMapPoint( lon: number, lat: number ) {
  return [
    ( ( lon + 180 ) / 360 ) * WIDTH,
    ( ( 90 - lat ) / 180 ) * HEIGHT,
  ] as const;
}

export function FocusWorldMap( {
  countries,
  cities = [],
  selectedCountry,
  onSelectCountry,
}: FocusWorldMapProps ) {
  const { colors, resolvedTheme } = useSettingsStore();
  const [ zoom, setZoom ] = useState( 1 );
  const [ offset, setOffset ] = useState( { x: 0, y: 0 } );
  const [ baseOffset, setBaseOffset ] = useState( { x: 0, y: 0 } );
  const [ baseZoom, setBaseZoom ] = useState( 1 );

  const gesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Pan()
          .minDistance( 6 )
          .runOnJS( true )
          .onBegin( () => setBaseOffset( offset ) )
          .onUpdate( ( event ) => {
            setOffset( {
              x: Math.max( -140, Math.min( 140, baseOffset.x + event.translationX ) ),
              y: Math.max( -90, Math.min( 90, baseOffset.y + event.translationY ) ),
            } );
          } ),
        Gesture.Pinch()
          .runOnJS( true )
          .onBegin( () => setBaseZoom( zoom ) )
          .onUpdate( ( event ) => {
            setZoom( Math.max( 1, Math.min( 2.8, Number( ( baseZoom * event.scale ).toFixed( 2 ) ) ) ) );
          } )
      ),
    [ baseOffset, baseZoom, offset, zoom ]
  );

  const continentPaths = useMemo(
    () =>
      CONTINENT_RINGS.map( ( ring ) => {
        const pts = ring.map( ( { lon, lat } ) => toMapPoint( lon, lat ) );
        return pts.map( ( [ x, y ], idx ) => `${ idx === 0 ? 'M' : 'L' }${ x.toFixed( 1 ) },${ y.toFixed( 1 ) }` ).join( ' ' ) + ' Z';
      } ),
    []
  );

  const showCityMarkers = zoom >= 1.35 || Boolean( selectedCountry );

  return (
    <View style={[ styles.container, { backgroundColor: colors.surface, borderColor: colors.border } ]}>
      <View style={styles.toolbar}>
        <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
          {showCityMarkers ? 'City & country clusters' : 'Pinch or zoom to reveal city clusters'}
        </Text>
        <View style={styles.controls}>
          <TouchableOpacity
            onPress={() => {
              setZoom( 1 );
              setOffset( { x: 0, y: 0 } );
            }}
            accessibilityRole="button"
            accessibilityLabel="Reset map view"
            style={[ styles.iconBtn, { backgroundColor: colors.surfaceSecondary } ]}
          >
            <Ionicons name="locate-outline" size={15} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setZoom( ( z ) => Math.min( 2.6, Number( ( z + 0.35 ).toFixed( 2 ) ) ) )}
            accessibilityRole="button"
            accessibilityLabel="Zoom in map"
            style={[ styles.iconBtn, { backgroundColor: colors.surfaceSecondary } ]}
          >
            <Ionicons name="add" size={16} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setZoom( ( z ) => Math.max( 1, Number( ( z - 0.35 ).toFixed( 2 ) ) ) )}
            accessibilityRole="button"
            accessibilityLabel="Zoom out map"
            style={[ styles.iconBtn, { backgroundColor: colors.surfaceSecondary } ]}
          >
            <Ionicons name="remove" size={16} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      <GestureDetector gesture={gesture}>
        <View style={[ styles.mapBox, { backgroundColor: resolvedTheme === 'dark' ? '#10252C' : '#D5EAF2' } ]}>
          <Svg width="100%" height={HEIGHT} viewBox={`0 0 ${ WIDTH } ${ HEIGHT }`}>
            <Rect
              x={0}
              y={0}
              width={WIDTH}
              height={HEIGHT}
              fill={resolvedTheme === 'dark' ? '#10252C' : '#D5EAF2'}
            />
            <G
              transform={`translate(${ offset.x } ${ offset.y }) scale(${ zoom }) translate(${ ( WIDTH * ( 1 - zoom ) ) / ( 2 * zoom ) } ${ ( HEIGHT * ( 1 - zoom ) ) / ( 2 * zoom ) })`}
            >
              {[ -60, -30, 0, 30, 60 ].map( ( lat ) => {
                const [ , y ] = toMapPoint( 0, lat );
                return (
                  <Line
                    key={`lat-${ lat }`}
                    x1={0}
                    y1={y}
                    x2={WIDTH}
                    y2={y}
                    stroke={colors.accent}
                    strokeOpacity={0.12}
                    strokeWidth={0.6}
                  />
                );
              } )}
              {continentPaths.map( ( path, index ) => (
                <Path
                  key={index}
                  d={path}
                  fill={resolvedTheme === 'dark' ? '#2A4E45' : '#BDDDC9'}
                  stroke={resolvedTheme === 'dark' ? '#436E63' : '#7AA691'}
                  strokeWidth={0.7}
                />
              ) )}

              {countries.map( ( item ) => {
                const coords = getCountryCoords( item.country );
                const [ x, y ] = toMapPoint( coords.lon, coords.lat );
                const selected = selectedCountry === item.country;
                const hasActiveRoom = ( item.active_rooms ?? 0 ) > 0;
                const hasAvailableRoom = ( item.available_rooms ?? 0 ) > 0;
                const fill = hasActiveRoom ? '#E9B96E' : hasAvailableRoom && item.active_users === 0 ? '#A78BFA' : '#65D6B0';
                const r = selected ? 7.5 : 5.5;
                return (
                  <G key={item.country}>
                    <Circle cx={x} cy={y} r={r + 3.5} fill={fill} fillOpacity={selected ? 0.38 : 0.2} />
                    <Circle
                      cx={x}
                      cy={y}
                      r={r}
                      fill={fill}
                      stroke={selected ? colors.text : colors.surface}
                      strokeWidth={selected ? 1.8 : 1.1}
                    />
                  </G>
                );
              } )}

              {showCityMarkers &&
                cities
                  .filter( ( c ) => !selectedCountry || c.country === selectedCountry )
                  .map( ( city ) => {
                    const coords = getCityCoords( city.country, city.city );
                    const [ x, y ] = toMapPoint( coords.lon, coords.lat );
                    const fill = ( city.active_rooms ?? 0 ) > 0 ? '#E9B96E' : ( city.available_rooms ?? 0 ) > 0 ? '#A78BFA' : '#65D6B0';
                    return (
                      <Circle
                        key={`${ city.country }-${ city.city }`}
                        cx={x}
                        cy={y}
                        r={3.8}
                        fill={fill}
                        stroke={colors.surface}
                        strokeWidth={1}
                      />
                    );
                  } )}
            </G>
          </Svg>
        </View>
      </GestureDetector>

      <Text style={[ styles.legend, { color: colors.textSecondary } ]}>
        ● Mint: Studying · ● Lavender: Open rooms · ● Amber: Active rooms
      </Text>

      {countries.length > 0 && (
        <View style={styles.countryChips}>
          {countries.map( ( c ) => {
            const count = c.available_rooms ?? c.active_rooms ?? 0;
            const summary = c.active_users > 0
              ? `${ c.country } (${ c.active_users })`
              : `${ c.country } (${ count } room${ count === 1 ? '' : 's' })`;
            return (
              <Chip
                key={`map-chip-${ c.country }`}
                label={summary}
                selected={selectedCountry === c.country}
                onPress={() => onSelectCountry( selectedCountry === c.country ? null : c.country )}
              />
            );
          } )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create( {
  container: {
    width: '100%',
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  caption: { fontSize: 12, flex: 1 },
  controls: { flexDirection: 'row', gap: 6 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapBox: {
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
  },
  legend: { fontSize: 11, textAlign: 'center' },
  countryChips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
} );
