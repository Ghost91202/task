import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Svg, { Circle, ClipPath, Defs, G, Line, Path, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Chip } from '../ui/Chip';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  CONTINENT_RINGS,
  getCountryCoords,
  projectOrthographic,
} from '../../utils/worldGlobeMath';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export interface CountryCluster {
  country: string;
  active_users: number;
  active_rooms?: number;
  available_rooms?: number;
}

interface FocusWorldGlobeProps {
  countries: CountryCluster[];
  selectedCountry: string | null;
  onSelectCountry: ( country: string | null ) => void;
}

const SIZE = 264;
const CENTER = SIZE / 2;

export const FocusWorldGlobe: React.FC<FocusWorldGlobeProps> = ( {
  countries,
  selectedCountry,
  onSelectCountry,
} ) => {
  const [ isFocused, setIsFocused ] = useState( true );
  const [ isAppActive, setIsAppActive ] = useState( true );
  useFocusEffect(
    useCallback( () => {
      setIsFocused( true );
      return () => setIsFocused( false );
    }, [] )
  );
  useEffect( () => {
    const sub = AppState.addEventListener( 'change', ( s ) => setIsAppActive( s === 'active' ) );
    return () => sub.remove();
  }, [] );
  const { colors, resolvedTheme, reducedMotion, systemReducedMotion } = useSettingsStore();
  const isReduced = reducedMotion || systemReducedMotion;

  const [ viewState, setViewState ] = useState( {
    lon: 35,
    lat: 20,
    anchorLon: 35,
    anchorLat: 20,
  } );
  const rotLon = viewState.lon;
  const rotLat = viewState.lat;
  const [ zoom, setZoom ] = useState( 1 );
  const [ pinchBaseZoom, setPinchBaseZoom ] = useState( 1 );
  const [ paused, setPaused ] = useState( false );

  // Subtle calm idle rotation when screen is focused, app is active, and reduced motion is off
  useEffect( () => {
    if ( !isFocused || !isAppActive || isReduced || paused ) return;
    const id = setInterval( () => {
      setViewState( ( prev ) => ( {
        ...prev,
        lon: ( ( prev.lon + 0.65 + 180 ) % 360 ) - 180,
      } ) );
    }, 60 );
    return () => clearInterval( id );
  }, [ isAppActive, isFocused, isReduced, paused ] );

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance( 6 )
        .runOnJS( true )
        .onBegin( () => {
          setViewState( ( s ) => ( { ...s, anchorLon: s.lon, anchorLat: s.lat } ) );
        } )
        .onUpdate( ( event ) => {
          setViewState( ( s ) => ( {
            ...s,
            lon: ( ( s.anchorLon - event.translationX * 0.45 + 180 ) % 360 ) - 180,
            lat: Math.max( -65, Math.min( 65, s.anchorLat + event.translationY * 0.35 ) ),
          } ) );
        } ),
    []
  );

  const pinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .runOnJS( true )
        .onBegin( () => {
          setPinchBaseZoom( zoom );
        } )
        .onUpdate( ( event ) => {
          const next = Math.max( 0.8, Math.min( 1.4, Number( ( pinchBaseZoom * event.scale ).toFixed( 2 ) ) ) );
          setZoom( next );
        } ),
    [ pinchBaseZoom, zoom ]
  );

  const globeGesture = useMemo(
    () => Gesture.Simultaneous( panGesture, pinchGesture ),
    [ panGesture, pinchGesture ]
  );

  const radius = 104 * zoom;

  useEffect( () => {
    if ( !selectedCountry ) return;
    const coords = getCountryCoords( selectedCountry );
    const frame = requestAnimationFrame( () => {
      setViewState( ( s ) => ( {
        ...s,
        lon: coords.lon,
        lat: Math.max( -55, Math.min( 55, coords.lat ) ),
        anchorLon: coords.lon,
        anchorLat: Math.max( -55, Math.min( 55, coords.lat ) ),
      } ) );
    } );
    return () => cancelAnimationFrame( frame );
  }, [ selectedCountry ] );

  const continentPolygons = useMemo( () => {
    return CONTINENT_RINGS.map( ( ring, idx ) => {
      const projected = ring.map( ( pt ) => projectOrthographic( pt, rotLon, rotLat, CENTER, CENTER, radius ) );
      const out: { x: number; y: number }[] = [];
      for ( let i = 0; i < projected.length; i++ ) {
        const a = projected[ i ];
        const b = projected[ ( i + 1 ) % projected.length ];
        const aVis = a.depth >= 0;
        const bVis = b.depth >= 0;
        if ( aVis ) out.push( { x: a.x, y: a.y } );
        if ( aVis !== bVis ) {
          const u = a.depth / ( a.depth - b.depth );
          const hx = ( a.x - CENTER ) + u * ( b.x - a.x );
          const hy = ( a.y - CENTER ) + u * ( b.y - a.y );
          const len = Math.hypot( hx, hy );
          if ( len > 0 ) {
            out.push( {
              x: CENTER + ( hx / len ) * radius,
              y: CENTER + ( hy / len ) * radius,
            } );
          }
        }
      }
      if ( out.length < 3 ) return null;
      const points = out.map( ( p ) => `${ p.x.toFixed( 1 ) },${ p.y.toFixed( 1 ) }` ).join( ' ' );
      return { idx, points };
    } ).filter( ( item ): item is { idx: number; points: string } => item !== null );
  }, [ radius, rotLat, rotLon ] );

  const graticuleLines = useMemo( () => {
    const paths: string[] = [];
    for ( let lat = -60; lat <= 60; lat += 30 ) {
      const pts: string[] = [];
      for ( let lon = -180; lon <= 180; lon += 15 ) {
        const p = projectOrthographic( { lat, lon }, rotLon, rotLat, CENTER, CENTER, radius );
        if ( p.visible ) pts.push( `${ pts.length === 0 ? 'M' : 'L' }${ p.x.toFixed( 1 ) } ${ p.y.toFixed( 1 ) }` );
      }
      if ( pts.length > 2 ) paths.push( pts.join( ' ' ) );
    }
    return paths;
  }, [ radius, rotLat, rotLon ] );

  const nodes = useMemo( () => {
    return countries
      .map( ( cluster ) => {
        const coords = getCountryCoords( cluster.country );
        const projected = projectOrthographic( coords, rotLon, rotLat, CENTER, CENTER, radius );
        return {
          ...cluster,
          ...projected,
        };
      } )
      .filter( ( n ) => n.visible );
  }, [ countries, radius, rotLat, rotLon ] );

  const selectedCluster = countries.find( ( c ) => c.country === selectedCountry ) ?? null;

  return (
    <View style={[ styles.wrap, { backgroundColor: colors.surface, borderColor: colors.border } ]}>
      <View style={styles.toolbar}>
        <Text style={[ styles.caption, { color: colors.textSecondary } ]}>
          Drag globe to explore active regions
        </Text>
        <View style={styles.controls}>
          {!isReduced && (
            <TouchableOpacity
              onPress={() => setPaused( ( p ) => !p )}
              accessibilityRole="button"
              accessibilityLabel={paused ? 'Resume globe rotation' : 'Pause globe rotation'}
              style={[ styles.iconBtn, { backgroundColor: colors.surfaceSecondary } ]}
            >
              <Ionicons name={paused ? 'play' : 'pause'} size={15} color={colors.text} />
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => {
              setZoom( 1 );
              setViewState( { lon: 35, lat: 20, anchorLon: 35, anchorLat: 20 } );
            }}
            accessibilityRole="button"
            accessibilityLabel="Reset globe camera"
            style={[ styles.iconBtn, { backgroundColor: colors.surfaceSecondary } ]}
          >
            <Ionicons name="locate-outline" size={16} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setZoom( ( z ) => Math.min( 1.25, Number( ( z + 0.12 ).toFixed( 2 ) ) ) )}
            accessibilityRole="button"
            accessibilityLabel="Zoom in globe"
            style={[ styles.iconBtn, { backgroundColor: colors.surfaceSecondary } ]}
          >
            <Ionicons name="add" size={16} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setZoom( ( z ) => Math.max( 0.8, Number( ( z - 0.12 ).toFixed( 2 ) ) ) )}
            accessibilityRole="button"
            accessibilityLabel="Zoom out globe"
            style={[ styles.iconBtn, { backgroundColor: colors.surfaceSecondary } ]}
          >
            <Ionicons name="remove" size={16} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      <GestureDetector gesture={globeGesture}>
        <View style={styles.svgBox}>
          <Svg width={SIZE} height={SIZE}>
            <Defs>
              <RadialGradient id="oceanGrad" cx="45%" cy="40%" r="65%">
                <Stop offset="0%" stopColor={resolvedTheme === 'dark' ? '#25454C' : '#DCEEF5'} />
                <Stop offset="100%" stopColor={resolvedTheme === 'dark' ? '#10252C' : '#C2DFEB'} />
              </RadialGradient>
              <ClipPath id="globeClip">
                <Circle cx={CENTER} cy={CENTER} r={radius} />
              </ClipPath>
            </Defs>
            <Circle
              cx={CENTER}
              cy={CENTER}
              r={radius + 7}
              fill="none"
              stroke={colors.accent}
              strokeOpacity={0.14}
              strokeWidth={1}
            />
            <Circle
              cx={CENTER}
              cy={CENTER}
              r={radius}
              fill="url(#oceanGrad)"
              stroke={colors.accent}
              strokeOpacity={0.48}
              strokeWidth={1.3}
            />
            <G clipPath="url(#globeClip)">
              {graticuleLines.map( ( d, i ) => (
                <Path
                  key={`g-${ i }`}
                  d={d}
                  fill="none"
                  stroke={colors.accent}
                  strokeWidth={0.75}
                  strokeOpacity={0.16}
                />
              ) )}
              <Line
                x1={CENTER}
                y1={CENTER - radius}
                x2={CENTER}
                y2={CENTER + radius}
                stroke={colors.accent}
                strokeWidth={0.7}
                strokeOpacity={0.16}
              />
              {continentPolygons.map( ( poly ) => (
                <Polygon
                  key={`c-${ poly.idx }`}
                  points={poly.points}
                  fill={resolvedTheme === 'dark' ? '#315A50' : '#B8DACB'}
                  fillOpacity={0.94}
                  stroke={resolvedTheme === 'dark' ? '#487368' : '#7BA895'}
                  strokeWidth={0.65}
                />
              ) )}
            </G>
            <G>
              {nodes.map( ( node ) => {
                const selected = selectedCountry === node.country;
                const weight = Math.max( node.active_users, node.available_rooms ?? 0, node.active_rooms ?? 0 );
                const dotRadius = Math.min( 12, 5.5 + Math.sqrt( weight ) * 1.4 );
                const hasActiveRoom = ( node.active_rooms ?? 0 ) > 0;
                const hasAvailableRoom = ( node.available_rooms ?? 0 ) > 0;
                const fill = hasActiveRoom ? '#E9B96E' : hasAvailableRoom && node.active_users === 0 ? '#A78BFA' : '#65D6B0';
                return (
                  <G key={node.country}>
                    <Circle
                      cx={node.x}
                      cy={node.y}
                      r={dotRadius + 5}
                      fill={fill}
                      fillOpacity={selected ? 0.36 : 0.2}
                    />
                    <Circle
                      cx={node.x}
                      cy={node.y}
                      r={dotRadius}
                      fill={fill}
                      stroke={selected ? colors.text : colors.surface}
                      strokeWidth={selected ? 2 : 1.5}
                    />
                  </G>
                );
              } )}
            </G>
          </Svg>
          {nodes.map( ( node ) => (
            <TouchableOpacity
              key={`hit-${ node.country }`}
              onPress={() => onSelectCountry( selectedCountry === node.country ? null : node.country )}
              accessibilityRole="button"
              accessibilityLabel={`Inspect ${ node.country }`}
              style={{
                position: 'absolute',
                left: node.x - 18,
                top: node.y - 18,
                width: 36,
                height: 36,
                borderRadius: 18,
              }}
            />
          ) )}
        </View>
      </GestureDetector>

      <Text style={[ styles.caption, { color: colors.textSecondary, textAlign: 'center' } ]}>
        ● Mint: Studying · ● Lavender: Open rooms · ● Amber: Active sessions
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
                key={`globe-chip-${ c.country }`}
                label={summary}
                selected={selectedCountry === c.country}
                onPress={() => onSelectCountry( selectedCountry === c.country ? null : c.country )}
              />
            );
          } )}
        </View>
      )}

      {selectedCluster ? (
        <View style={[ styles.selectedPill, { backgroundColor: colors.accentLight, borderColor: colors.accent } ]}>
          <Text style={[ styles.selectedTitle, { color: colors.text } ]}>
            {selectedCluster.country}: {selectedCluster.active_users} studying · {selectedCluster.available_rooms ?? selectedCluster.active_rooms ?? 0} open rooms
          </Text>
          <TouchableOpacity onPress={() => onSelectCountry( null )}>
            <Text style={[ styles.clearLink, { color: colors.accent } ]}>Show all</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create( {
  wrap: {
    borderWidth: 1,
    borderRadius: BorderRadius.xl,
    padding: Spacing.md,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  toolbar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  caption: { fontSize: Typography.fontSize.xs, flex: 1 },
  controls: { flexDirection: 'row', gap: 6 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  svgBox: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  countryChips: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  selectedPill: {
    width: '100%',
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  selectedTitle: { fontSize: Typography.fontSize.xs, fontWeight: '600', flex: 1 },
  clearLink: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
} );
