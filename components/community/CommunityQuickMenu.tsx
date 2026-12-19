import React, { useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { useAuthStore } from '../../stores/authStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { AGE_PROFILES } from '../../theme/ageProfiles';
import { BorderRadius, Spacing, TouchTarget } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

type CommunityOptionId =
  | 'for_you'
  | 'following'
  | 'groups'
  | 'create_post'
  | 'saved_posts'
  | 'focus_world';

const OPTION_DETAILS: Record<
  CommunityOptionId,
  { label: string; description: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  for_you: { label: 'For You', description: 'Browse the community feed', icon: 'sparkles-outline' },
  following: { label: 'Following', description: 'Posts from people you follow', icon: 'people-outline' },
  groups: { label: 'Groups', description: 'Study circles and shared plans', icon: 'people-circle-outline' },
  create_post: { label: 'Create Post', description: 'Share a study update or question', icon: 'create-outline' },
  saved_posts: { label: 'Saved Posts', description: 'Return to bookmarked posts', icon: 'bookmark-outline' },
  focus_world: { label: 'Focus World', description: 'Find a study room', icon: 'globe-outline' },
};

export const CommunityQuickMenu: React.FC = () => {
  const router = useRouter();
  const triggerRef = useRef<React.ComponentRef<typeof View>>(null);
  const { width, height } = useWindowDimensions();
  const { user, isGuest } = useAuthStore();
  const { ageProfile, colors } = useSettingsStore();
  const policy = AGE_PROFILES[ageProfile] || AGE_PROFILES.adult;
  const signedIn = !isGuest && Boolean(user?.id);
  const [visible, setVisible] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 12, left: 12 });

  const options = useMemo(() => {
    if (!policy.communityEnabled) return [];
    const available: CommunityOptionId[] = ['for_you'];
    if (signedIn) {
      available.push('following', 'groups', 'create_post', 'saved_posts', 'focus_world');
    }
    return available.map((id) => ({ id, ...OPTION_DETAILS[id] }));
  }, [policy.communityEnabled, signedIn]);

  const openMenu = () => {
    triggerRef.current?.measureInWindow((x, y, _triggerWidth, triggerHeight) => {
      const menuWidth = Math.min(300, width - 24);
      const menuHeight = Math.min(height - 24, 58 + options.length * 52);
      setMenuPosition({
        top: Math.max(12, Math.min(y + triggerHeight + 8, height - menuHeight - 12)),
        left: Math.max(12, Math.min(x, width - menuWidth - 12)),
      });
      setVisible(true);
    });
  };

  const selectOption = (id: CommunityOptionId) => {
    setVisible(false);
    if (id === 'create_post') {
      router.push('/community/post-editor' as never);
    } else if (id === 'focus_world') {
      router.push('/community/world' as never);
    } else if (id === 'saved_posts') {
      router.push({ pathname: '/community', params: { section: 'for_you', saved: '1' } } as never);
    } else {
      router.push({ pathname: '/community', params: { section: id } } as never);
    }
  };

  if (!policy.communityEnabled) return null;

  const menuWidth = Math.min(300, width - 24);
  const menuHeight = Math.min(height - 24, 58 + options.length * 52);

  return (
    <>
      <View ref={triggerRef} collapsable={false}>
        <TouchableOpacity
          onPress={openMenu}
          accessibilityRole="button"
          accessibilityLabel="Open Community shortcuts"
          accessibilityState={{ expanded: visible }}
          style={[
            styles.trigger,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={[styles.triggerIcon, { backgroundColor: colors.accentLight }]}>
            <Ionicons name="people-outline" size={18} color={colors.accent} />
          </View>
          <View style={styles.triggerCopy}>
            <Text style={[styles.triggerTitle, { color: colors.text }]}>Community</Text>
            <Text style={[styles.triggerDescription, { color: colors.textSecondary }]} numberOfLines={1}>
              Posts, groups, and study spaces
            </Text>
          </View>
          <Ionicons name="chevron-down" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      </View>

      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={() => setVisible(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel="Close Community shortcuts"
            onPress={() => setVisible(false)}
          />
          <View
            style={[
              styles.menu,
              {
                top: menuPosition.top,
                left: menuPosition.left,
                width: menuWidth,
                maxHeight: menuHeight,
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <Text style={[styles.menuHeading, { color: colors.text }]}>Community</Text>
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {options.map((option) => (
                <TouchableOpacity
                  key={option.id}
                  onPress={() => selectOption(option.id)}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  style={styles.option}
                >
                  <Ionicons name={option.icon} size={19} color={colors.accent} />
                  <View style={styles.optionCopy}>
                    <Text style={[styles.optionTitle, { color: colors.text }]}>{option.label}</Text>
                    <Text style={[styles.optionDescription, { color: colors.textSecondary }]}>
                      {option.description}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  trigger: {
    minHeight: TouchTarget.minimum,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  triggerIcon: {
    width: 32,
    height: 32,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  triggerCopy: { flex: 1 },
  triggerTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  triggerDescription: { fontSize: Typography.fontSize.xs, marginTop: 1 },
  modalRoot: { flex: 1 },
  menu: {
    position: 'absolute',
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    padding: Spacing.xs,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 12,
  },
  menuHeading: {
    paddingHorizontal: Spacing.sm,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.sm,
    fontSize: Typography.fontSize.sm,
    fontWeight: '800',
  },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.md,
  },
  optionCopy: { flex: 1 },
  optionTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700' },
  optionDescription: { fontSize: Typography.fontSize.xs, marginTop: 1 },
});
