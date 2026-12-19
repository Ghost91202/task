import React, { useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../components/ui/AppText';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { UnderlineTabs } from '../components/ui/UnderlineTabs';
import { ShareCardCanvas } from '../components/share/ShareCardCanvas';
import { useToastStore } from '../components/ui/Toast';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useStudyStore } from '../stores/studyStore';
import { exportSvgCardToFile } from '../utils/shareCardExport';
import { buildShareCardSvg, SHARE_CARD_DIMENSIONS, SHARE_CARD_THEMES } from '../utils/shareCardSvg';
import { BorderRadius, Spacing, TouchTarget } from '../theme/spacing';
import { Typography } from '../theme/typography';
import type {
  ShareCardAspect,
  ShareCardPayload,
  ShareCardTemplate,
  ShareCardTheme,
} from '../types/messaging';

type StudioTab = 'template' | 'style' | 'details';

const TEMPLATES: { id: ShareCardTemplate; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'focus_achievement', label: 'Focus', icon: 'timer-outline' },
  { id: 'study_streak', label: 'Streak', icon: 'flame-outline' },
  { id: 'weekly_report', label: 'Weekly', icon: 'bar-chart-outline' },
  { id: 'room_invitation', label: 'Invite', icon: 'people-outline' },
  { id: 'study_plan', label: 'Plan', icon: 'map-outline' },
  { id: 'public_journal', label: 'Journal', icon: 'book-outline' },
  { id: 'leaderboard', label: 'Rank', icon: 'trophy-outline' },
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
    entityType?: ShareCardPayload['entityType'];
    entityId?: string;
    private?: string;
  }>();

  const router = useRouter();
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const { user } = useAuthStore();
  const { colors } = useSettingsStore();
  const { currentStreak } = useStudyStore();

  const isPrivateSource = params.private === '1';

  const [studioTab, setStudioTab] = useState<StudioTab>('template');
  const [template, setTemplate] = useState<ShareCardTemplate>(
    params.template ?? 'focus_achievement'
  );
  const [aspect, setAspect] = useState<ShareCardAspect>('portrait');
  const [theme, setTheme] = useState<ShareCardTheme>(
    params.template === 'room_invitation'
      ? 'deep_lavender'
      : params.template === 'study_streak'
        ? 'warm_amber'
        : params.template === 'study_plan'
          ? 'ocean_blue'
          : 'midnight_sage'
  );
  const [format, setFormat] = useState<'png' | 'jpeg'>('png');
  const [includeUsername, setIncludeUsername] = useState(true);
  const [includeStats, setIncludeStats] = useState(true);
  const [includeExcerpt, setIncludeExcerpt] = useState(!isPrivateSource);
  const [busy, setBusy] = useState(false);

  const svgRef = useRef<{ toDataURL?: (cb: (data: string) => void) => void } | null>(null);

  const payload: ShareCardPayload = useMemo(() => {
    const uname = params.username || user?.username || null;
    if (template === 'study_streak') {
      return {
        template,
        eyebrow: 'STUDY STREAK',
        title: params.title || 'Consistency creates results.',
        metricValue: params.metricValue || String(Math.max(1, currentStreak)),
        metricLabel: 'DAY STREAK',
        subtitle: params.subtitle || 'Daily focus milestone',
        username: uname,
      };
    }
    if (template === 'room_invitation') {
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
    if (template === 'study_plan') {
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
    if (template === 'weekly_report') {
      return {
        template,
        eyebrow: 'WEEKLY REPORT',
        title: params.title || 'Focused this week.',
        metricValue: params.metricValue || '10h',
        subtitle: params.subtitle || 'Discipline over distraction.',
        chartBars: [45, 70, 50, 90, 65, 80, 95],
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
      metricValue: params.metricValue || (template === 'focus_achievement' ? '10h' : undefined),
      subtitle: params.subtitle || 'Discipline over distraction.',
      excerpt: params.excerpt,
      username: uname,
      isPrivateResource: isPrivateSource,
      entityType: params.entityType,
      entityId: params.entityId,
    };
  }, [currentStreak, isPrivateSource, params, template, user?.username]);

  const currentUsername = user?.username;
  const shareDeepLink = useMemo(() => {
    if (params.entityType === 'room' && params.entityId)
      return `https://7ask.app/rooms/${params.entityId}`;
    if (params.entityType === 'post' && params.entityId)
      return `https://7ask.app/community/comments/${params.entityId}`;
    if (params.entityType === 'journal' && params.entityId)
      return `https://7ask.app/journal/shared?id=${params.entityId}`;
    if (currentUsername) return `https://7ask.app/u/${currentUsername}`;
    return 'https://7ask.app';
  }, [currentUsername, params.entityId, params.entityType]);

  const captureNativeBase64 = async (): Promise<string | null> => {
    if (Platform.OS === 'web' || !svgRef.current?.toDataURL) return null;
    return new Promise<string | null>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 2500);
      try {
        svgRef.current!.toDataURL!((base64) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const cleaned = (base64 || '').replace(/^data:image\/[a-zA-Z+]+;base64,/, '').trim();
          resolve(cleaned || null);
        });
      } catch {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      }
    });
  };

  const handleExport = async (mode: 'share' | 'save') => {
    setBusy(true);
    try {
      const { svg, width: w, height: h } = buildShareCardSvg({
        payload,
        aspect,
        theme,
        includeUsername,
        includeStats,
        includeExcerpt,
      });
      const nativeBase64Png = await captureNativeBase64();
      const res = await exportSvgCardToFile({
        svgString: svg,
        width: w,
        height: h,
        format,
        fileName: `7ask-${template}-${Date.now()}`,
        mode,
        nativeBase64Png,
      });
      useToastStore.getState().show(res.message, 'success');
    } catch (err) {
      useToastStore
        .getState()
        .show(err instanceof Error ? err.message : 'Unable to export share card.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async () => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(shareDeepLink);
      useToastStore.getState().show('Link copied to clipboard.', 'success');
    } else {
      useToastStore.getState().show(shareDeepLink, 'info');
    }
  };

  const previewWidth = Math.min(width - 56, 300);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      <View
        style={[
          styles.header,
          { borderBottomColor: colors.borderSubtle, backgroundColor: colors.background },
        ]}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.iconBtn}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Share Studio</Text>
        <TouchableOpacity
          onPress={() => router.push('/messages' as never)}
          accessibilityRole="button"
          accessibilityLabel="Send in 7ask messages"
          style={styles.iconBtn}
        >
          <Ionicons name="paper-plane-outline" size={19} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollBody}
        showsVerticalScrollIndicator={false}
      >
        {/* Clean live preview stage */}
        <View
          style={[
            styles.previewStage,
            { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={[styles.ratioPill, { backgroundColor: colors.surface }]}>
            <Text style={[styles.ratioText, { color: colors.textSecondary }]}>
              {SHARE_CARD_DIMENSIONS[aspect].label} · {format.toUpperCase()}
            </Text>
          </View>
          <ShareCardCanvas
            svgRef={svgRef}
            payload={payload}
            aspect={aspect}
            theme={theme}
            includeUsername={includeUsername}
            includeStats={includeStats}
            includeExcerpt={includeExcerpt}
            maxWidth={previewWidth}
          />
        </View>

        {/* Focused 3-tab control dock */}
        <View style={styles.dockWrap}>
          <UnderlineTabs
            options={[
              { id: 'template', label: 'Template' },
              { id: 'style', label: 'Style' },
              { id: 'details', label: 'Details' },
            ]}
            selectedId={studioTab}
            onSelect={setStudioTab}
          />

          <Animated.View
            key={studioTab}
            entering={reduceMotion ? undefined : FadeIn.duration(160)}
            style={styles.dockBody}
          >
            {studioTab === 'template' && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.templateRail}
              >
                {TEMPLATES.map((t) => {
                  const selected = template === t.id;
                  return (
                    <TouchableOpacity
                      key={t.id}
                      onPress={() => setTemplate(t.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={[
                        styles.templateTile,
                        {
                          backgroundColor: selected ? colors.accentLight : colors.surface,
                          borderColor: selected ? colors.accent : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Ionicons
                        name={t.icon}
                        size={20}
                        color={selected ? colors.accent : colors.textSecondary}
                      />
                      <Text
                        style={[
                          styles.templateLabel,
                          { color: selected ? colors.accent : colors.text },
                        ]}
                      >
                        {t.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            {studioTab === 'style' && (
              <View style={styles.styleStack}>
                <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
                  COLOR THEME
                </Text>
                <View style={styles.swatchRow}>
                  {Object.values(SHARE_CARD_THEMES).map((th) => {
                    const selected = theme === th.id;
                    return (
                      <TouchableOpacity
                        key={th.id}
                        onPress={() => setTheme(th.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Theme ${th.label}`}
                        accessibilityState={{ selected }}
                        style={styles.swatchItem}
                      >
                        <View
                          style={[
                            styles.swatchOuter,
                            {
                              borderColor: selected ? colors.accent : 'transparent',
                            },
                          ]}
                        >
                          <View style={[styles.swatchDot, { backgroundColor: th.bgStart }]}>
                            <View style={[styles.swatchAccent, { backgroundColor: th.accent }]} />
                          </View>
                        </View>
                        <Text
                          style={[
                            styles.swatchLabel,
                            { color: selected ? colors.text : colors.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {th.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.sectionLabel, { color: colors.textTertiary, marginTop: 4 }]}>
                  SIZE &amp; FORMAT
                </Text>
                <View style={styles.chipsWrap}>
                  {(Object.entries(SHARE_CARD_DIMENSIONS) as [ShareCardAspect, { label: string }][]).map(
                    ([id, meta]) => (
                      <Chip
                        key={id}
                        label={meta.label}
                        selected={aspect === id}
                        onPress={() => setAspect(id)}
                      />
                    )
                  )}
                  <Chip label="PNG" selected={format === 'png'} onPress={() => setFormat('png')} />
                  <Chip label="JPEG" selected={format === 'jpeg'} onPress={() => setFormat('jpeg')} />
                </View>
              </View>
            )}

            {studioTab === 'details' && (
              <View
                style={[
                  styles.detailsCard,
                  { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={styles.toggleRow}>
                  <View style={styles.toggleText}>
                    <Text style={[styles.toggleLabel, { color: colors.text }]}>Show @username</Text>
                    <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>
                      Displays your handle on the card footer
                    </Text>
                  </View>
                  <Switch
                    value={includeUsername}
                    onValueChange={setIncludeUsername}
                    trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                  />
                </View>

                <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.toggleRow}>
                  <View style={styles.toggleText}>
                    <Text style={[styles.toggleLabel, { color: colors.text }]}>Show focus stats</Text>
                    <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>
                      Includes streak, minutes, or chart bars
                    </Text>
                  </View>
                  <Switch
                    value={includeStats}
                    onValueChange={setIncludeStats}
                    trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                  />
                </View>

                {Boolean(payload.excerpt) && (
                  <>
                    <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />
                    <View style={styles.toggleRow}>
                      <View style={styles.toggleText}>
                        <Text style={[styles.toggleLabel, { color: colors.text }]}>
                          Include excerpt
                        </Text>
                        <Text style={[styles.toggleSub, { color: colors.textSecondary }]}>
                          Only visible when permitted for sharing
                        </Text>
                      </View>
                      <Switch
                        value={includeExcerpt}
                        onValueChange={setIncludeExcerpt}
                        trackColor={{ false: colors.surfaceSecondary, true: colors.accent }}
                      />
                    </View>
                  </>
                )}
              </View>
            )}
          </Animated.View>
        </View>
      </ScrollView>

      {/* Sticky clear bottom action bar */}
      <View
        style={[
          styles.bottomBar,
          { backgroundColor: colors.surface, borderTopColor: colors.borderSubtle },
        ]}
      >
        <View style={styles.primaryAction}>
          <Button
            title="Share Card"
            loading={busy}
            onPress={() => void handleExport('share')}
          />
        </View>
        <TouchableOpacity
          onPress={() => void handleExport('save')}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Save image"
          style={[
            styles.secondaryIconBtn,
            { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
          ]}
        >
          <Ionicons name="download-outline" size={20} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => void handleCopyLink()}
          accessibilityRole="button"
          accessibilityLabel="Copy link"
          style={[
            styles.secondaryIconBtn,
            { backgroundColor: colors.surfaceSecondary, borderColor: colors.borderSubtle },
          ]}
        >
          <Ionicons name="link-outline" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xs,
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: {
    minWidth: TouchTarget.minimum,
    minHeight: TouchTarget.minimum,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: Typography.fontSize.base,
    fontWeight: '700',
  },
  scrollBody: {
    padding: Spacing.md,
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  previewStage: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.md,
  },
  ratioPill: {
    position: 'absolute',
    top: Spacing.sm,
    right: Spacing.sm,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    zIndex: 2,
  },
  ratioText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  dockWrap: {
    gap: Spacing.xs,
  },
  dockBody: {
    paddingTop: 2,
  },
  templateRail: {
    gap: Spacing.xs,
    paddingVertical: 2,
  },
  templateTile: {
    width: 72,
    height: 70,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  templateLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  styleStack: {
    gap: Spacing.sm,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  swatchItem: {
    alignItems: 'center',
    gap: 4,
    width: 66,
  },
  swatchOuter: {
    padding: 3,
    borderRadius: BorderRadius.full,
    borderWidth: 2,
  },
  swatchDot: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    padding: 6,
  },
  swatchAccent: {
    width: 11,
    height: 11,
    borderRadius: 6,
  },
  swatchLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  detailsCard: {
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.md,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm + 2,
    gap: Spacing.sm,
  },
  toggleText: { flex: 1, gap: 2 },
  toggleLabel: { fontSize: Typography.fontSize.sm, fontWeight: '600' },
  toggleSub: { fontSize: Typography.fontSize.xs },
  divider: { height: StyleSheet.hairlineWidth },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  primaryAction: { flex: 1 },
  secondaryIconBtn: {
    width: TouchTarget.minimum,
    height: TouchTarget.minimum,
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
