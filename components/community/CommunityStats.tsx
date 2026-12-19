import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { Badge } from '../ui/Badge';
import { BottomSheet } from '../ui/BottomSheet';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { FlowCard } from '../ui/FlowCard';
import { GuideBanner } from '../ui/GuideBanner';
import { SearchInput } from '../ui/SearchInput';
import { SegmentedControl } from '../ui/SegmentedControl';
import { FocusWorldGlobe } from './FocusWorldGlobe';
import { FocusWorldMap } from './FocusWorldMap';
import {
  getCommunityLeaderboard,
  getCommunityWorldActivity,
  getCountryStudyDetails,
  type CommunityLeaderboardEntry,
  type CommunityWorldActivity,
  type CountryStudyDetails,
} from '../../repositories/communityRepository';
import { isSupabaseConfigured, supabase } from '../../services/supabase/client';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { isUuid } from '../../utils/idUtils';
import { normalizeCountryName } from '../../utils/worldGlobeMath';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

export function CommunityStats( {
  mode,
  refreshSignal = 0,
  externalFilterOpen = false,
  onCloseExternalFilter,
}: {
  mode: 'leaderboard' | 'world';
  refreshSignal?: number;
  externalFilterOpen?: boolean;
  onCloseExternalFilter?: () => void;
} ) {
  const router = useRouter();
  const { user, isGuest } = useAuthStore();
  const { colors } = useSettingsStore();
  const viewerId = user?.id || 'guest_user';

  const [ scope, setScope ] = useState<'global' | 'country' | 'city' | 'friends'>( 'global' );
  const [ metric, setMetric ] = useState<'focus' | 'xp'>( 'focus' );
  const [ timeframe, setTimeframe ] = useState<'today' | 'week' | 'month' | 'all'>( 'week' );
  const [ leaderFilterOpen, setLeaderFilterOpen ] = useState( false );
  const [ rows, setRows ] = useState<CommunityLeaderboardEntry[]>( [] );
  const [ world, setWorld ] = useState<CommunityWorldActivity | null>( null );
  const [ worldView, setWorldView ] = useState<'globe' | 'map' | 'list'>( 'globe' );
  const [ regionSearch, setRegionSearch ] = useState( '' );
  const [ regionSort, setRegionSort ] = useState<'active' | 'rooms' | 'name'>( 'active' );
  const [ globalOnlyFilter, setGlobalOnlyFilter ] = useState( false );
  const [ selectedCountry, setSelectedCountry ] = useState<string | null>( null );
  const [ myRegionCountry, setMyRegionCountry ] = useState<string | null>( null );

  useEffect( () => {
    if ( mode !== 'world' || !isSupabaseConfigured || !isUuid( viewerId ) ) return;
    let active = true;
    void Promise.resolve(
      supabase.from( 'profiles' ).select( 'country' ).eq( 'id', viewerId ).maybeSingle()
    ).then( ( { data } ) => {
      if ( !active ) return;
      setMyRegionCountry( normalizeCountryName( ( data?.country as string | null ) ?? null ) );
    } ).catch( () => { } );
    return () => { active = false; };
  }, [ mode, viewerId ] );
  const [ countrySheetOpen, setCountrySheetOpen ] = useState( false );
  const [ regionPickerOpen, setRegionPickerOpen ] = useState( false );
  const [ countryDetails, setCountryDetails ] = useState<CountryStudyDetails | null>( null );
  const [ countryLoading, setCountryLoading ] = useState( false );
  const [ joiningRoomId, setJoiningRoomId ] = useState<string | null>( null );
  const [ busy, setBusy ] = useState( true );
  const [ error, setError ] = useState<string | null>( null );
  const [ retry, setRetry ] = useState( 0 );

  useEffect( () => {
    let active = true;
    let settled = false;
    const forceFetch = retry > 0 || refreshSignal > 0;
    const loadingTimer = setTimeout( () => {
      if ( active && !settled && ( ( mode === 'leaderboard' && rows.length === 0 ) || ( mode === 'world' && !world ) ) ) {
        setBusy( true );
      }
      if ( active && !settled ) setError( null );
    }, 0 );

    const request =
      mode === 'leaderboard'
        ? getCommunityLeaderboard( metric, timeframe, scope, viewerId, forceFetch )
        : getCommunityWorldActivity( viewerId, forceFetch );

    void request
      .then( ( result ) => {
        settled = true;
        if ( !active ) return;
        setError( null );
        if ( mode === 'leaderboard' ) {
          setRows( result as CommunityLeaderboardEntry[] );
        } else {
          const snapshot=result as CommunityWorldActivity;
          // Apply the same floor to older cached responses and live results. Preserve public rooms.
          setWorld({...snapshot,
            countries: snapshot.countries.filter(c=>c.active_users>=5 || (c.available_rooms ?? c.active_rooms ?? 0)>0)
              .map(c=>c.active_users>=5?c:{...c,active_users:0}),
            cities: snapshot.cities.filter(c=>c.active_users>=5),
          });
        }
      } )
      .catch( ( e ) => {
        settled = true;
        if ( active ) {
          setError( e instanceof Error ? e.message : 'Community data is temporarily unavailable.' );
        }
      } )
      .finally( () => {
        settled = true;
        if ( active ) setBusy( false );
      } );

    return () => {
      active = false;
      clearTimeout( loadingTimer );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ metric, mode, timeframe, retry, refreshSignal, scope, viewerId ] );

  const handleOpenProfile = ( row: CommunityLeaderboardEntry ) => {
    if ( row.username ) {
      router.push( `/u/${ row.username }` as never );
      return;
    }
    router.push( `/profile/public?userId=${ row.user_id }` as never );
  };

  const handleInspectCountry = async ( country: string | null ) => {
    if ( !country ) {
      setSelectedCountry( null );
      setCountrySheetOpen( false );
      return;
    }
    setSelectedCountry( country );
    setCountrySheetOpen( true );
    setCountryDetails( null );
    setCountryLoading( true );
    try {
      const details = await getCountryStudyDetails( country, viewerId );
      setCountryDetails(details ? {...details,
        active_users:details.active_users>=5?details.active_users:0,
        subjects:details.subjects.filter(s=>s.active_users>=5),
        cities:details.cities.filter(c=>c.active_users>=5),
      }:null);
    } catch {
      setCountryDetails( null );
    } finally {
      setCountryLoading( false );
    }
  };

  const handleJoinRoom = async ( roomId: string ) => {
    if ( isGuest || !user?.id ) {
      setCountrySheetOpen( false );
      router.push( '/(auth)/login' );
      return;
    }
    setJoiningRoomId( roomId );
    try {
      const { error: joinErr } = await supabase.rpc( 'join_discoverable_focus_room', { p_room_id: roomId } );
      if ( joinErr ) throw joinErr;
      setCountrySheetOpen( false );
      router.push( '/(tabs)/timer?view=rooms' as never );
    } catch ( e ) {
      setError( e instanceof Error ? e.message : 'Unable to join room right now.' );
    } finally {
      setJoiningRoomId( null );
    }
  };



  if ( mode === 'leaderboard' ) {
    const podium = rows.length >= 3 ? rows.slice( 0, 3 ) : [];
    const orderedPodium =
      podium.length === 3 ? [ podium[ 1 ], podium[ 0 ], podium[ 2 ] ] : [];
    const remainingRows = podium.length === 3 ? rows.slice( 3 ) : rows;
    const VISIBLE_LIMIT = 20;
    const visibleList = remainingRows.slice( 0, VISIBLE_LIMIT );
    const visibleUserIds = new Set( [ ...podium, ...visibleList ].map( ( e ) => e.user_id ) );
    const ownEntryOutsideVisible = user?.id && !visibleUserIds.has( user.id )
      ? rows.find( ( r ) => r.user_id === user.id )
      : undefined;

    const timeframeLabel = timeframe === 'today' ? 'Today' : timeframe === 'week' ? 'This week' : timeframe === 'month' ? 'This month' : 'All time';
    const scopeLabel = scope[ 0 ].toUpperCase() + scope.slice( 1 );

    return (
      <View style={styles.stack}>
        <View style={styles.leaderControlRow}>
          <View style={styles.flexOne}>
            <SegmentedControl
              options={[
                { id: 'focus', label: 'Focus time' },
                { id: 'xp', label: 'XP' },
              ]}
              selectedId={metric}
              onSelect={( next ) => setMetric( next as 'focus' | 'xp' )}
            />
          </View>
          <TouchableOpacity
            onPress={() => setLeaderFilterOpen( true )}
            accessibilityRole="button"
            accessibilityLabel="Change timeframe and scope filters"
            style={[ styles.filterSummaryBtn, { backgroundColor: colors.surface, borderColor: colors.borderSubtle } ]}
          >
            <Ionicons name="options-outline" size={15} color={colors.accent} />
            <Text style={{ color: colors.text, fontSize: Typography.fontSize.xs, fontWeight: '600' }} numberOfLines={1}>
              {timeframeLabel} · {scopeLabel}
            </Text>
          </TouchableOpacity>
        </View>

        {busy ? (
          <ActivityIndicator color={colors.accent} />
        ) : error ? (
          <Card variant="outlined" style={styles.errorCard}>
            <Text style={{ color: colors.textSecondary }}>{error}</Text>
            <Button title="Retry" size="sm" variant="outline" onPress={() => setRetry( ( v ) => v + 1 )} />
          </Card>
        ) : rows.length === 0 ? (
          <EmptyState
            icon="🏅"
            title="No leaderboard scores yet"
            description="Only opted-in accounts with verified focus sessions or XP appear here."
          />
        ) : (
          <View style={styles.stack}>
            {orderedPodium.length > 0 && (
              <View style={styles.podiumRow}>
                {orderedPodium.map( ( entry ) => {
                  const isFirst = entry.rank_position === 1;
                  return (
                    <TouchableOpacity
                      key={`pod-${ entry.user_id }`}
                      onPress={() => handleOpenProfile( entry )}
                      accessibilityRole="button"
                      style={[
                        styles.podiumCard,
                        {
                          backgroundColor: isFirst ? colors.accentLight : colors.surface,
                          borderColor: isFirst ? colors.accent : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text style={[ styles.podiumRank, { color: colors.accent } ]}>
                        #{entry.rank_position}
                      </Text>
                      <Text numberOfLines={1} style={[ styles.podiumName, { color: colors.text } ]}>
                        {entry.display_name || ( entry.username ? `@${ entry.username }` : '7ask Member' )}
                      </Text>
                      <Text style={[ styles.podiumScore, { color: colors.textSecondary, fontVariant: [ 'tabular-nums' ] } ]}>
                        {metric === 'focus' ? `${ entry.score } min` : `${ entry.score } XP`}
                      </Text>
                    </TouchableOpacity>
                  );
                } )}
              </View>
            )}

            <View>
              {visibleList.map( ( row ) => {
                const isMe = row.user_id === user?.id;
                const displayName = row.display_name || ( row.username ? `@${ row.username }` : '7ask Member' );
                return (
                  <TouchableOpacity
                    key={row.user_id}
                    onPress={() => handleOpenProfile( row )}
                    accessibilityRole="button"
                    style={[
                      styles.flatLeaderRow,
                      { borderBottomColor: colors.borderSubtle },
                      isMe ? { backgroundColor: colors.accentLight, paddingHorizontal: Spacing.sm, borderRadius: BorderRadius.md } : null,
                    ]}
                  >
                    <Text style={[ styles.rankText, { color: isMe ? colors.accent : colors.textSecondary } ]}>
                      #{row.rank_position}
                    </Text>
                    <View style={[ styles.leaderAvatar, { backgroundColor: colors.surfaceSecondary } ]}>
                      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>
                        {displayName.charAt( 0 ).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.flexOne}>
                      <Text style={[ styles.rowName, { color: colors.text } ]} numberOfLines={1}>
                        {displayName}{isMe ? ' (You)' : ''}
                      </Text>
                      <Text style={[ styles.rowMeta, { color: colors.textSecondary } ]} numberOfLines={1}>
                        {row.username ? `@${ row.username } · ` : ''}Lv. {row.level_num}
                      </Text>
                    </View>
                    <Text style={[ styles.rowScore, { color: colors.text, fontVariant: [ 'tabular-nums' ] } ]}>
                      {metric === 'focus' ? `${ row.score } min` : `${ row.score } XP`}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                  </TouchableOpacity>
                );
              } )}
            </View>

            {ownEntryOutsideVisible ? (
              <TouchableOpacity
                key={`pinned-${ ownEntryOutsideVisible.user_id }`}
                onPress={() => handleOpenProfile( ownEntryOutsideVisible )}
                accessibilityRole="button"
              >
                <Card variant="outlined" style={[ styles.leaderRow, { borderColor: colors.accent, backgroundColor: colors.accentLight } ]}>
                  <Text style={[ styles.rankText, { color: colors.accent } ]}>#{ownEntryOutsideVisible.rank_position}</Text>
                  <View style={styles.flexOne}>
                    <Text style={[ styles.rowName, { color: colors.text } ]}>
                      Your rank · {ownEntryOutsideVisible.display_name || ( ownEntryOutsideVisible.username ? `@${ ownEntryOutsideVisible.username }` : 'You' )}
                    </Text>
                    <Text style={[ styles.rowMeta, { color: colors.textSecondary } ]}>
                      {ownEntryOutsideVisible.username ? `@${ ownEntryOutsideVisible.username } · ` : ''}Lv. {ownEntryOutsideVisible.level_num}
                    </Text>
                  </View>
                  <Text style={[ styles.rowScore, { color: colors.text, fontVariant: [ 'tabular-nums' ] } ]}>
                    {metric === 'focus' ? `${ ownEntryOutsideVisible.score } min` : `${ ownEntryOutsideVisible.score } XP`}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                </Card>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

        <Button
          title="Manage leaderboard privacy"
          variant="ghost"
          size="sm"
          onPress={() => router.push( '/privacy' as never )}
        />

        <BottomSheet
          visible={leaderFilterOpen || ( mode === 'leaderboard' && externalFilterOpen )}
          onClose={() => {
            setLeaderFilterOpen( false );
            onCloseExternalFilter?.();
          }}
          title="Leaderboard filters"
          subtitle="Choose timeframe and ranking scope"
          footer={
            <Button
              title="Apply"
              onPress={() => {
                setLeaderFilterOpen( false );
                onCloseExternalFilter?.();
              }}
              style={{ width: '100%' }}
            />
          }
        >
          <View style={styles.stack}>
            <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Time period</Text>
            <View style={styles.chipRow}>
              {( [ 'today', 'week', 'month', 'all' ] as const ).map( ( value ) => (
                <Chip
                  key={value}
                  label={value === 'today' ? 'Today' : value === 'week' ? 'This week' : value === 'month' ? 'This month' : 'All time'}
                  selected={timeframe === value}
                  onPress={() => setTimeframe( value )}
                />
              ) )}
            </View>
            <Text style={[ styles.sectionTitle, { color: colors.text, marginTop: Spacing.xs } ]}>Scope</Text>
            <View style={styles.chipRow}>
              {( [ 'global', 'country', 'city', 'friends' ] as const ).map( ( value ) => (
                <Chip
                  key={value}
                  label={value[ 0 ].toUpperCase() + value.slice( 1 )}
                  selected={scope === value}
                  onPress={() => setScope( value )}
                />
              ) )}
            </View>
          </View>
        </BottomSheet>
      </View>
    );
  }

  const visibleCities = ( world?.cities ?? [] ).filter(
    ( c ) => !selectedCountry || c.country === selectedCountry
  );
  const studyingNow = world?.studying_now ?? ( world?.countries ?? [] ).reduce( ( s, c ) => s + c.active_users, 0 );
  const activeRoomsCount = world?.active_rooms_count ?? 0;
  const availableRoomsCount = world?.available_rooms_count ?? world?.public_rooms_count ?? activeRoomsCount;
  const globalRoomsCount = world?.global_rooms_count ?? 0;
  const countriesCount = world?.countries.length ?? 0;

  const filteredCountries = ( world?.countries ?? [] )
    .filter( ( item ) => {
      const q = regionSearch.trim().toLowerCase();
      if ( !q ) return true;
      if ( item.country.toLowerCase().includes( q ) ) return true;
      return ( world?.cities ?? [] ).some(
        ( c ) => c.country === item.country && c.city.toLowerCase().includes( q )
      );
    } )
    .slice()
    .sort( ( a, b ) => {
      if ( regionSort === 'name' ) return a.country.localeCompare( b.country );
      if ( regionSort === 'rooms' ) {
        return ( ( b.available_rooms ?? b.active_rooms ?? 0 ) - ( a.available_rooms ?? a.active_rooms ?? 0 ) ) || ( b.active_users - a.active_users );
      }
      return ( b.active_users - a.active_users ) || ( ( b.available_rooms ?? b.active_rooms ?? 0 ) - ( a.available_rooms ?? a.active_rooms ?? 0 ) );
    } );

  return (
    <View style={styles.stack}>
      <GuideBanner
        guideKey="focus_world_intro"
        userId={viewerId}
        icon="globe-outline"
        title="Privacy-safe Focus World"
        description="Only accounts that explicitly opt in appear here, and personal city counts require 3+ active learners. Open rooms reflect explicitly published regions."
      />
      <FlowCard variant="contour" style={styles.worldHeroCard}>
        <View style={styles.worldHeroTopRow}>
          <Badge
            label={error ? 'Activity unavailable' : world ? 'Live study activity' : 'Loading activity…'}
            color={error ? colors.warning : colors.accent}
            backgroundColor={colors.accentLight}
          />
          <TouchableOpacity
            onPress={() => router.push( isGuest ? '/(auth)/login' : '/privacy' )}
            accessibilityRole="button"
            style={[ styles.presencePillBtn, { borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSecondary } ]}
          >
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
              Sharing settings
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.worldHeroMetricsRow}>
          <View style={styles.worldHeroMetric}>
            <Text style={[ styles.metricNum, { color: colors.accent } ]}>{error || !world || studyingNow < 5 ? '—' : studyingNow}</Text>
            <Text style={[ styles.metricLbl, { color: colors.textSecondary } ]}>Studying</Text>
          </View>
          <View style={[ styles.worldHeroMetric, { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.borderSubtle } ]}>
            <Text style={[ styles.metricNum, { color: colors.text } ]}>{error || !world ? '—' : activeRoomsCount}</Text>
            <Text style={[ styles.metricLbl, { color: colors.textSecondary } ]}>Active</Text>
          </View>
          <View style={[ styles.worldHeroMetric, { borderRightWidth: 1, borderColor: colors.borderSubtle } ]}>
            <Text style={[ styles.metricNum, { color: colors.text } ]}>{error || !world ? '—' : availableRoomsCount}</Text>
            <Text style={[ styles.metricLbl, { color: colors.textSecondary } ]}>Open rooms</Text>
          </View>
          <View style={styles.worldHeroMetric}>
            <Text style={[ styles.metricNum, { color: colors.text } ]}>{error || !world ? '—' : countriesCount}</Text>
            <Text style={[ styles.metricLbl, { color: colors.textSecondary } ]}>Countries</Text>
          </View>
        </View>
        {globalRoomsCount > 0 && !error && (
          <TouchableOpacity
            onPress={() => {
              setSelectedCountry( null );
              setGlobalOnlyFilter( ( prev ) => !prev );
            }}
            style={[ styles.globalRoomRow, { borderTopColor: colors.borderSubtle } ]}
          >
            <Ionicons name="planet-outline" size={14} color={colors.accent} />
            <Text style={{ color: colors.textSecondary, fontSize: 12, flex: 1 }}>
              {globalRoomsCount} global open room{globalRoomsCount === 1 ? '' : 's'} (no fixed country)
            </Text>
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '600' }}>
              {globalOnlyFilter ? 'Show all' : 'Filter Global'}
            </Text>
          </TouchableOpacity>
        )}
        {world?.usingLegacyFallback && !error && (
          <Text style={{ color: colors.textTertiary, fontSize: 11, marginTop: Spacing.xs }}>
            Showing live discoverable rooms; opt-in learner heartbeats finish syncing once the latest server migration is pushed.
          </Text>
        )}
      </FlowCard>

      <SegmentedControl
        options={[
          { id: 'globe', label: '3D Earth' },
          { id: 'map', label: '2D Map' },
          { id: 'list', label: 'Regions' },
          { id: 'rooms', label: 'Rooms' },
        ]}
        selectedId={worldView}
        onSelect={( next ) => {
          if ( next === 'rooms' ) {
            router.push( '/(tabs)/timer?view=rooms' as never );
          } else {
            setWorldView( next as 'globe' | 'map' | 'list' );
          }
        }}
      />

      {busy ? (
        <ActivityIndicator color={colors.accent} />
      ) : error ? (
        <View style={styles.stack}>
          <Card variant="outlined" style={styles.errorCard}>
            <Text style={{ color: colors.textSecondary }}>{error}</Text>
            <Button title="Retry" size="sm" variant="outline" onPress={() => setRetry( ( v ) => v + 1 )} />
          </Card>
          {worldView === 'globe' && (
            <FocusWorldGlobe
              countries={[]}
              selectedCountry={null}
              onSelectCountry={() => { }}
            />
          )}
          {worldView === 'map' && (
            <FocusWorldMap
              countries={[]}
              cities={[]}
              selectedCountry={null}
              onSelectCountry={() => { }}
            />
          )}
          {worldView === 'list' && (
            <View style={styles.stack}>
              <SearchInput
                value={regionSearch}
                onChangeText={setRegionSearch}
                placeholder="Search country or city…"
              />
              <View style={styles.chipRow}>
                <Chip label="Most active" selected={regionSort === 'active'} onPress={() => setRegionSort( 'active' )} />
                <Chip label="Open rooms" selected={regionSort === 'rooms'} onPress={() => setRegionSort( 'rooms' )} />
                <Chip label="A–Z" selected={regionSort === 'name'} onPress={() => setRegionSort( 'name' )} />
              </View>
            </View>
          )}
        </View>
      ) : !world || ( world.countries.length === 0 && activeRoomsCount === 0 && availableRoomsCount === 0 ) ? (
        <>
          {worldView === 'globe' && (
            <View>
              <FocusWorldGlobe
                countries={[]}
                selectedCountry={null}
                onSelectCountry={() => { }}
              />
              <View style={styles.globeFooterRow}>
                <Button
                  title="Region list"
                  variant="outline"
                  size="sm"
                  onPress={() => setWorldView( 'list' )}
                  style={styles.flexOne}
                />
                <Button
                  title="Choose region"
                  variant="outline"
                  size="sm"
                  onPress={() => setRegionPickerOpen( true )}
                  style={styles.flexOne}
                />
              </View>
            </View>
          )}
          {worldView === 'map' && (
            <FocusWorldMap
              countries={[]}
              cities={[]}
              selectedCountry={null}
              onSelectCountry={() => { }}
            />
          )}
          {worldView === 'list' && (
            <View style={styles.stack}>
              <SearchInput
                value={regionSearch}
                onChangeText={setRegionSearch}
                placeholder="Search country or city…"
              />
              <View style={styles.chipRow}>
                <Chip label="Most active" selected={regionSort === 'active'} onPress={() => setRegionSort( 'active' )} />
                <Chip label="Open rooms" selected={regionSort === 'rooms'} onPress={() => setRegionSort( 'rooms' )} />
                <Chip label="A–Z" selected={regionSort === 'name'} onPress={() => setRegionSort( 'name' )} />
              </View>
            </View>
          )}
          <EmptyState
            icon="🌍"
            title="No shared activity right now"
            description="Only opted-in accounts and real open rooms appear here. Personal city clusters unlock when 3+ participants opt in."
            actionLabel="Create or Join Study Room"
            onAction={() => router.push( '/(tabs)/timer?view=rooms' as never )}
          />
        </>
      ) : (
        <>
          {worldView === 'globe' && (
            <View>
              <FocusWorldGlobe
                countries={world.countries}
                selectedCountry={selectedCountry}
                onSelectCountry={( country ) => void handleInspectCountry( country )}
              />
              <View style={styles.globeFooterRow}>
                <Button
                  title="Region list"
                  variant="outline"
                  size="sm"
                  onPress={() => setWorldView( 'list' )}
                  style={styles.flexOne}
                />
                <Button
                  title="Choose region"
                  variant="outline"
                  size="sm"
                  onPress={() => setRegionPickerOpen( true )}
                  style={styles.flexOne}
                />
              </View>
            </View>
          )}

          {worldView === 'map' && (
            <View>
              <FocusWorldMap
                countries={world.countries}
                cities={world.cities}
                selectedCountry={selectedCountry}
                onSelectCountry={( country ) => void handleInspectCountry( country )}
              />
            </View>
          )}

          {worldView === 'list' && (
            <View style={styles.stack}>
              <SearchInput
                value={regionSearch}
                onChangeText={setRegionSearch}
                placeholder="Search country or city…"
              />
              <View style={styles.chipRow}>
                <Chip
                  label="Most active"
                  selected={regionSort === 'active'}
                  onPress={() => setRegionSort( 'active' )}
                />
                <Chip
                  label="Open rooms"
                  selected={regionSort === 'rooms'}
                  onPress={() => setRegionSort( 'rooms' )}
                />
                <Chip
                  label="A–Z"
                  selected={regionSort === 'name'}
                  onPress={() => setRegionSort( 'name' )}
                />
                {myRegionCountry ? (
                  <Chip
                    label={`My region: ${ myRegionCountry }`}
                    selected={selectedCountry === myRegionCountry}
                    onPress={() => void handleInspectCountry( myRegionCountry )}
                  />
                ) : null}
              </View>
            </View>
          )}

          <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Active & open regions</Text>
          <View>
            {filteredCountries.map( ( item ) => {
              const roomCount = item.available_rooms ?? item.active_rooms ?? 0;
              return (
                <TouchableOpacity
                  key={item.country}
                  onPress={() => void handleInspectCountry( item.country )}
                  style={[
                    styles.flatRegionRow,
                    { borderBottomColor: colors.borderSubtle },
                    selectedCountry === item.country ? { backgroundColor: colors.accentLight, paddingHorizontal: Spacing.sm, borderRadius: BorderRadius.md } : null,
                  ]}
                >
                  <View style={styles.flexOne}>
                    <Text style={{ color: colors.text, fontWeight: '600', fontSize: Typography.fontSize.sm }}>
                      {item.country}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 2 }}>
                      {roomCount > 0
                        ? `${ roomCount } open room${ roomCount === 1 ? '' : 's' }${ item.active_rooms ? ` (${ item.active_rooms } active)` : '' }`
                        : 'Opted-in learners studying'}
                    </Text>
                  </View>
                  <Text style={{ color: colors.accent, fontWeight: '700', fontVariant: [ 'tabular-nums' ] }}>
                    {item.active_users > 0 ? `${ item.active_users } studying` : `${ roomCount } room${ roomCount === 1 ? '' : 's' }`}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                </TouchableOpacity>
              );
            } )}
          </View>

          {visibleCities.length > 0 && (
            <>
              <Text style={[ styles.sectionTitle, { color: colors.text, marginTop: Spacing.sm } ]}>
                Published cities & study hubs
              </Text>
              <View>
                {visibleCities.map( ( item ) => (
                  <TouchableOpacity
                    key={`${ item.country }-${ item.city }`}
                    onPress={() => void handleInspectCountry( item.country )}
                    style={[ styles.flatRegionRow, { borderBottomColor: colors.borderSubtle } ]}
                  >
                    <Text style={{ color: colors.text, flex: 1 }}>
                      {item.city}, {item.country}
                    </Text>
                    <Text style={{ color: colors.accent, fontWeight: '700', fontVariant: [ 'tabular-nums' ] }}>
                      {item.active_users > 0
                        ? `${ item.active_users } studying`
                        : `${ item.available_rooms ?? 1 } room${ ( item.available_rooms ?? 1 ) === 1 ? '' : 's' }`}
                    </Text>
                  </TouchableOpacity>
                ) )}
              </View>
            </>
          )}

          {( world?.rooms ?? [] ).length > 0 && (
            <View style={[ styles.stack, { marginTop: Spacing.sm } ]}>
              <View style={styles.worldHeroTopRow}>
                <Text style={[ styles.sectionTitle, { color: colors.text } ]}>
                  {globalOnlyFilter
                    ? 'Global open study rooms'
                    : selectedCountry
                      ? `Open rooms in ${ selectedCountry }`
                      : 'Open & active study rooms'}
                </Text>
                {( globalOnlyFilter || selectedCountry ) ? (
                  <TouchableOpacity
                    onPress={() => {
                      setGlobalOnlyFilter( false );
                      setSelectedCountry( null );
                    }}
                  >
                    <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '600' }}>Show all</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {( world?.rooms ?? [] )
                .filter( ( rm ) => {
                  const rmCountry = normalizeCountryName( rm.country );
                  if ( globalOnlyFilter ) return !rmCountry;
                  if ( selectedCountry ) return rmCountry === selectedCountry;
                  return true;
                } )
                .map( ( room ) => {
                  const isLive = Boolean( room.session_started_at || room.timer_phase === 'focus' || room.timer_phase === 'break' );
                  const rmCountry = normalizeCountryName( room.country );
                  const regionLabel = rmCountry
                    ? `${ room.city ? `${ room.city }, ` : '' }${ rmCountry }`
                    : 'Global';
                  return (
                    <Card key={`world-room-${ room.id }`} variant="outlined" style={styles.leaderRow}>
                      <View style={styles.flexOne}>
                        <View style={styles.chipRow}>
                          <Text style={[ styles.rowName, { color: colors.text } ]}>{room.name}</Text>
                          <Badge
                            label={isLive ? 'Active' : 'Open'}
                            color={isLive ? '#D97706' : colors.accent}
                            backgroundColor={colors.accentLight}
                          />
                        </View>
                        <Text style={[ styles.rowMeta, { color: colors.textSecondary, marginTop: 2 } ]}>
                          {room.visibility.toUpperCase()} · {regionLabel} · {room.member_count}/{room.max_participants} · {room.goal_minutes}m
                          {room.subject_name ? ` · ${ room.subject_name }` : ''}
                          {room.host_username ? ` · @${ room.host_username }` : ''}
                        </Text>
                      </View>
                      <Button
                        title="Join"
                        size="sm"
                        loading={joiningRoomId === room.id}
                        onPress={() => void handleJoinRoom( room.id )}
                      />
                    </Card>
                  );
                } )}
            </View>
          )}
        </>
      )}

      {/* Region Picker Bottom Sheet */}
      <BottomSheet
        visible={regionPickerOpen || ( mode === 'world' && externalFilterOpen )}
        onClose={() => {
          setRegionPickerOpen( false );
          onCloseExternalFilter?.();
        }}
        title="Choose region"
        subtitle="Inspect active countries and open study rooms"
      >
        <View style={styles.stack}>
          {!world || world.countries.length === 0 ? (
            <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.sm }}>
              No active countries are currently sharing presence. Turn on optional Focus World check-in from Privacy to share your country cleanly.
            </Text>
          ) : (
            world.countries.map( ( c ) => (
              <TouchableOpacity
                key={`pick-${ c.country }`}
                onPress={() => {
                  setRegionPickerOpen( false );
                  onCloseExternalFilter?.();
                  void handleInspectCountry( c.country );
                }}
                style={[ styles.flatRegionRow, { borderBottomColor: colors.borderSubtle } ]}
              >
                <Text style={{ color: colors.text, fontWeight: '600', flex: 1 }}>{c.country}</Text>
                <Text style={{ color: colors.accent, fontWeight: '700' }}>{c.active_users ? c.active_users+' studying' : 'Count hidden'}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
              </TouchableOpacity>
            ) )
          )}
        </View>
      </BottomSheet>

      {/* Region Detail Summary Sheet */}
      <BottomSheet
        visible={countrySheetOpen && Boolean( selectedCountry )}
        onClose={() => setCountrySheetOpen( false )}
        title={selectedCountry || 'Region Activity'}
        subtitle={
          countryDetails
            ? countryDetails.active_users < 5 ? "Counts shown for five or more students" : `${ countryDetails.active_users } opted-in student${ countryDetails.active_users === 1 ? '' : 's' } active right now`
            : countryLoading ? 'Loading activity…' : 'Regional activity is unavailable. Try again later.'
        }
        footer={
          <Button
            title="Discover All Rooms"
            onPress={() => {
              setCountrySheetOpen( false );
              router.push( '/(tabs)/timer?view=rooms' as never );
            }}
            style={{ width: '100%' }}
          />
        }
      >
        {countryLoading ? (
          <ActivityIndicator color={colors.accent} />
        ) : countryDetails ? (
          <View style={styles.stack}>
            {countryDetails.subjects.length > 0 && (
              <View style={styles.stack}>
                <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Popular Subjects</Text>
                <View style={styles.chipRow}>
                  {countryDetails.subjects.map( ( s ) => (
                    <Badge
                      key={s.subject}
                      label={`${ s.subject } (${ s.active_users })`}
                      color={colors.accent}
                      backgroundColor={colors.accentLight}
                    />
                  ) )}
                </View>
              </View>
            )}

            {countryDetails.cities.length > 0 && (
              <View style={styles.stack}>
                <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Active Cities (3+ opted-in)</Text>
                {countryDetails.cities.map( ( c ) => (
                  <View key={c.city} style={[ styles.regionRow, { borderBottomWidth: 1, borderBottomColor: colors.borderSubtle, paddingVertical: 6 } ]}>
                    <Text style={{ color: colors.text }}>{c.city}</Text>
                    <Text style={{ color: colors.accent, fontWeight: '700' }}>{c.active_users} active</Text>
                  </View>
                ) )}
              </View>
            )}

            <Text style={[ styles.sectionTitle, { color: colors.text } ]}>Discoverable Study Rooms</Text>
            {countryDetails.rooms.length === 0 ? (
              <Text style={{ color: colors.textSecondary, fontSize: Typography.fontSize.xs }}>
                No public or authorized rooms are currently open in {countryDetails.country}.
              </Text>
            ) : (
              countryDetails.rooms.map( ( room ) => {
                const isLive = Boolean( room.session_started_at || room.timer_phase === 'focus' || room.timer_phase === 'break' );
                return (
                  <Card key={room.id} variant="outlined" style={styles.leaderRow}>
                    <View style={styles.flexOne}>
                      <View style={styles.chipRow}>
                        <Text style={[ styles.rowName, { color: colors.text } ]}>{room.name}</Text>
                        <Badge
                          label={isLive ? 'Active' : 'Open'}
                          color={isLive ? '#D97706' : colors.accent}
                          backgroundColor={colors.accentLight}
                        />
                      </View>
                      <Text style={[ styles.rowMeta, { color: colors.textSecondary } ]}>
                        {room.member_count}/{room.max_participants} members · {room.goal_minutes}m
                        {room.city ? ` · ${ room.city }` : ''}
                        {room.subject_name ? ` · ${ room.subject_name }` : ''}
                      </Text>
                    </View>
                    <Button
                      title="Join"
                      size="sm"
                      loading={joiningRoomId === room.id}
                      onPress={() => void handleJoinRoom( room.id )}
                    />
                  </Card>
                );
              } )
            )}
          </View>
        ) : null}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create( {
  stack: { gap: Spacing.md },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  leaderControlRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  filterSummaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.sm,
    minHeight: 38,
  },
  flatLeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  leaderAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  worldHeroCard: { marginBottom: 0 },
  worldHeroTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, marginBottom: Spacing.sm },
  globalRoomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    borderTopWidth: 1,
    paddingTop: Spacing.sm,
    marginTop: Spacing.sm,
  },
  presencePillBtn: {
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
  },
  worldHeroMetricsRow: { flexDirection: 'row', alignItems: 'center' },
  worldHeroMetric: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  globeFooterRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  flatRegionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  errorCard: { padding: Spacing.md, gap: Spacing.sm },
  metricNum: { fontSize: Typography.fontSize.lg, fontWeight: '700', fontVariant: [ 'tabular-nums' ] },
  metricLbl: { fontSize: 11, textAlign: 'center', marginTop: 2 },
  podiumRow: { flexDirection: 'row', gap: Spacing.xs },
  podiumCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    padding: Spacing.sm,
    alignItems: 'center',
    gap: 2,
  },
  podiumRank: { fontSize: Typography.fontSize.sm, fontWeight: '800' },
  podiumName: { fontSize: Typography.fontSize.xs, fontWeight: '700' },
  podiumScore: { fontSize: Typography.fontSize.xs },
  leaderRow: {
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  rankText: { fontWeight: '700', width: 32 },
  flexOne: { flex: 1 },
  rowName: { fontWeight: '700', fontSize: Typography.fontSize.sm },
  rowMeta: { fontSize: Typography.fontSize.xs },
  rowScore: { fontWeight: '700', fontSize: Typography.fontSize.sm },
  presenceCard: { padding: Spacing.md },
  presenceHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  presenceTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  presenceSub: { fontSize: Typography.fontSize.xs, marginTop: 2 },
  updatedMeta: { fontSize: Typography.fontSize.xs },
  sectionTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  regionRow: {
    padding: Spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
} );
