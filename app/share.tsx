import React, { useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../components/ui/AppText';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Chip } from '../components/ui/Chip';
import { ShareCardCanvas } from '../components/share/ShareCardCanvas';
import { useToastStore } from '../components/ui/Toast';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useStudyStore } from '../stores/studyStore';
import { exportSvgCardToFile } from '../utils/shareCardExport';
import { buildShareCardSvg, SHARE_CARD_DIMENSIONS, SHARE_CARD_THEMES } from '../utils/shareCardSvg';
import { Spacing, TouchTarget } from '../theme/spacing';
import { Typography } from '../theme/typography';
import type { ShareCardAspect, ShareCardPayload, ShareCardTemplate, ShareCardTheme } from '../types/messaging';

const TEMPLATES: { id: ShareCardTemplate; label: string }[] = [
  { id: 'focus_achievement', label: 'Focus Best' },
  { id: 'study_streak', label: 'Study Streak' },
  { id: 'weekly_report', label: 'Weekly Report' },
  { id: 'room_invitation', label: 'Room Invite' },
  { id: 'study_plan', label: 'Study Plan' },
  { id: 'public_journal', label: 'Journal' },
  { id: 'leaderboard', label: 'Leaderboard' },
];

export default function ShareStudioScreen() {
  const params = useLocalSearchParams<{
    template?: ShareCardTemplate;
    title?: string;
    subtitle?: string;
    metricValue?: string;
    metricLabel?: string;
    meta?: string;
    excerpt?: string;
    username?: string;
    entityType?: ShareCardPayload[ 'entityType' ];
    entityId?: string;
    private?: string;
  }>();

  const router = useRouter();
  const { width } = useWindowDimensions();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { currentStreak } = useStudyStore();

  const isPrivateSource = params.private === '1';

  const [ template, setTemplate ] = useState<ShareCardTemplate>( params.template ?? 'focus_achievement' );
  const [ aspect, setAspect ] = useState<ShareCardAspect>( 'portrait' );
  const [ theme, setTheme ] = useState<ShareCardTheme>(
    params.template === 'room_invitation'
      ? 'deep_lavender'
      : params.template === 'study_streak'
        ? 'warm_amber'
        : params.template === 'study_plan'
          ? 'ocean_blue'
          : 'midnight_sage'
  );
  const [ format, setFormat ] = useState<'png' | 'jpeg'>( 'png' );
  const [ includeUsername, setIncludeUsername ] = useState( true );
  const [ includeStats, setIncludeStats ] = useState( true );
  const [ includeExcerpt, setIncludeExcerpt ] = useState( !isPrivateSource );
  const [ busy, setBusy ] = useState( false );

  const svgRef = useRef<{ toDataURL?: ( cb: ( data: string ) => void ) => void } | null>( null );

  const payload: ShareCardPayload = useMemo( () => {
    const uname = params.username || user?.username || null;
    if ( template === 'study_streak' ) {
      return {
        template,
        eyebrow: 'STUDY STREAK',
        title: params.title || 'Consistency creates results.',
        metricValue: params.metricValue || String( Math.max( 1, currentStreak ) ),
        metricLabel: 'DAY STREAK',
        subtitle: params.subtitle || 'Daily focus milestone',
        username: uname,
      };
    }
    if ( template === 'room_invitation' ) {
      return {
        template,
        eyebrow: "YOU'RE INVITED",
        title: params.title || 'Study with me.',
        subtitle: params.subtitle || '45-minute focus session',
        metaLine: params.meta,
        ctaLabel: 'Join on 7ask',
        username: uname,
        entityType: 'room',
        entityId: params.entityId,
      };
    }
    if ( template === 'study_plan' ) {
      return {
        template,
        eyebrow: 'MY STUDY PLAN',
        title: params.title || 'Learn. Focus. Repeat.',
        subtitle: params.subtitle || 'Structured daily focus blocks',
        excerpt: params.excerpt || 'Explore my plan on 7ask',
        username: uname,
        entityType: 'plan',
        entityId: params.entityId,
      };
    }
    if ( template === 'weekly_report' ) {
      return {
        template,
        eyebrow: 'WEEKLY REPORT',
        title: params.title || 'Focused this week.',
        metricValue: params.metricValue || '10h',
        subtitle: params.subtitle || 'Discipline over distraction.',
        chartBars: [ 45, 70, 50, 90, 65, 80, 95 ],
        username: uname,
      };
    }
    return {
      template,
      eyebrow:
        template === 'leaderboard'
          ? 'LEADERBOARD RANK'
          : template === 'public_journal'
            ? 'STUDY JOURNAL'
            : 'PERSONAL BEST',
      title: params.title || 'Focused this week.',
      metricValue: params.metricValue || ( template === 'focus_achievement' ? '10h' : undefined ),
      subtitle: params.subtitle || 'Discipline over distraction.',
      excerpt: params.excerpt,
      username: uname,
      isPrivateResource: isPrivateSource,
      entityType: params.entityType,
      entityId: params.entityId,
    };
  }, [ currentStreak, isPrivateSource, params, template, user?.username ] );

  const currentUsername = user?.username;
  const shareDeepLink = useMemo( () => {
    if ( params.entityType === 'room' && params.entityId ) return `https://7ask.app/rooms/${ params.entityId }`;
    if ( params.entityType === 'post' && params.entityId ) return `https://7ask.app/community/comments/${ params.entityId }`;
    if ( params.entityType === 'journal' && params.entityId ) return `https://7ask.app/journal/shared?id=${ params.entityId }`;
    if ( currentUsername ) return `https://7ask.app/u/${ currentUsername }`;
    return 'https://7ask.app';
  }, [ currentUsername, params.entityId, params.entityType ] );

  const captureNativeBase64 = async (): Promise<string | null> => {
    if ( Platform.OS === 'web' || !svgRef.current?.toDataURL ) return null;
    return new Promise<string | null>( ( resolve ) => {
      try {
        svgRef.current!.toDataURL!( ( base64 ) => resolve( base64 || null ) );
      } catch {
        resolve( null );
      }
    } );
  };

  const handleExport = async ( mode: 'share' | 'save' ) => {
    setBusy( true );
    try {
      const { svg, width: w, height: h } = buildShareCardSvg( {
        payload,
        aspect,
        theme,
        includeUsername,
        includeStats,
        includeExcerpt,
      } );
      const nativeBase64Png = await captureNativeBase64();
      const res = await exportSvgCardToFile( {
        svgString: svg,
        width: w,
        height: h,
        format,
        fileName: `7ask-${ template }-${ Date.now() }`,
        mode,
        nativeBase64Png,
      } );
      useToastStore.getState().show( res.message, 'success' );
    } catch ( err ) {
      useToastStore.getState().show( err instanceof Error ? err.message : 'Unable to export share card.', 'error' );
    } finally {
      setBusy( false );
    }
  };

  const handleCopyLink = async () => {
    if ( Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard ) {
      await navigator.clipboard.writeText( shareDeepLink );
      useToastStore.getState().show( 'Link copied to clipboard.', 'success' );
    } else {
      useToastStore.getState().show( shareDeepLink, 'info' );
    }
  };

  return (
    <SafeAreaView style={[ styles.container, { backgroundColor: colors.background } ]} edges={[ 'top', 'bottom' ]}>
      <View style={[ styles.header, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.surface } ]}>
        <TouchableOpacity onPress={() => router.back()} accessibilityLabel="Back" style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[ styles.title, { color: colors.text } ]}>Share Studio</Text>
        <View style={{ width: TouchTarget.minimum }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ShareCardCanvas
          svgRef={svgRef}
          payload={payload}
          aspect={aspect}
          theme={theme}
          includeUsername={includeUsername}
          includeStats={includeStats}
          includeExcerpt={includeExcerpt}
          maxWidth={width - 48}
        />

        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>TEMPLATE</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {TEMPLATES.map( ( t ) => (
              <Chip key={t.id} label={t.label} selected={template === t.id} onPress={() => setTemplate( t.id )} />
            ) )}
          </ScrollView>
        </View>

        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>THEME</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {( Object.values( SHARE_CARD_THEMES ) ).map( ( th ) => (
              <Chip key={th.id} label={th.label} selected={theme === th.id} onPress={() => setTheme( th.id )} />
            ) )}
          </ScrollView>
        </View>

        <View style={styles.section}>
          <Text style={[ styles.label, { color: colors.textSecondary } ]}>ASPECT RATIO &amp; FORMAT</Text>
          <View style={styles.chipsWrap}>
            {( Object.entries( SHARE_CARD_DIMENSIONS ) as [ ShareCardAspect, { label: string } ][] ).map( ( [ id, meta ] ) => (
              <Chip key={id} label={meta.label} selected={aspect === id} onPress={() => setAspect( id )} />
            ) )}
            <Chip label="PNG" selected={format === 'png'} onPress={() => setFormat( 'png' )} />
            <Chip label="JPEG" selected={format === 'jpeg'} onPress={() => setFormat( 'jpeg' )} />
          </View>
        </View>

        <Card variant="outlined" style={styles.privacyCard}>
          <View style={styles.toggleRow}>
            <Text style={[ styles.toggleLabel, { color: colors.text } ]}>Include @username</Text>
            <Switch value={includeUsername} onValueChange={setIncludeUsername} trackColor={{ false: colors.surfaceSecondary, true: colors.accent }} />
          </View>
          <View style={styles.toggleRow}>
            <Text style={[ styles.toggleLabel, { color: colors.text } ]}>Include statistics</Text>
            <Switch value={includeStats} onValueChange={setIncludeStats} trackColor={{ false: colors.surfaceSecondary, true: colors.accent }} />
          </View>
          {Boolean( payload.excerpt ) && (
            <View style={styles.toggleRow}>
              <Text style={[ styles.toggleLabel, { color: colors.text } ]}>Include permitted excerpt</Text>
              <Switch value={includeExcerpt} onValueChange={setIncludeExcerpt} trackColor={{ false: colors.surfaceSecondary, true: colors.accent }} />
            </View>
          )}
        </Card>

        <View style={styles.actionsGrid}>
          <Button
            title="Share image card"
            loading={busy}
            onPress={() => void handleExport( 'share' )}
            style={{ flex: 1 }}
          />
          <Button
            title="Save image"
            variant="outline"
            loading={busy}
            onPress={() => void handleExport( 'save' )}
            style={{ flex: 1 }}
          />
        </View>

        <View style={styles.actionsGrid}>
          <Button
            title="Share inside 7ask"
            variant="outline"
            onPress={() => router.push( '/messages' as never )}
            style={{ flex: 1 }}
          />
          <Button
            title="Copy link"
            variant="ghost"
            onPress={() => void handleCopyLink()}
            style={{ flex: 1 }}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create( {
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
    minHeight: 58,
    borderBottomWidth: 1,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: Typography.fontSize.base, fontWeight: '700', textAlign: 'center' },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing[ '4xl' ] },
  section: { gap: Spacing.xs },
  label: { fontSize: Typography.fontSize.xs, fontWeight: '700', letterSpacing: 0.4 },
  chipsRow: { flexDirection: 'row', gap: Spacing.xs },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  privacyCard: { padding: Spacing.md, gap: Spacing.sm },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleLabel: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  actionsGrid: { flexDirection: 'row', gap: Spacing.sm },
} );
