import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText as Text } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useToastStore } from '../ui/Toast';
import { BILLING_CONFIGURATION, SUBSCRIPTION_PLANS, type SubscriptionTier } from '../../constants/entitlements';
import { useSettingsStore } from '../../stores/settingsStore';
import { BorderRadius, Spacing } from '../../theme/spacing';
import { Typography } from '../../theme/typography';

interface SubscriptionSheetProps {
  visible: boolean;
  onClose: () => void;
  currentTier: SubscriptionTier;
}

export const SubscriptionSheet: React.FC<SubscriptionSheetProps> = ( {
  visible,
  onClose,
  currentTier,
} ) => {
  const { colors } = useSettingsStore();

  const handleStoreAction = ( action: 'upgrade' | 'restore' ) => {
    if ( !BILLING_CONFIGURATION.isConfigured ) {
      useToastStore.getState().show(
        action === 'upgrade'
          ? 'Store checkout requires Google Play Billing / RevenueCat credentials.'
          : 'Purchase restoration is available once store billing is configured.',
        'info',
        3600
      );
      return;
    }
    useToastStore.getState().show( 'Connecting to Google Play Billing...', 'info' );
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Membership & Entitlements"
      subtitle="Transparent breakdown of Focus Free and Focus Plus capabilities."
      footer={<Button title="Close" variant="outline" onPress={onClose} style={{ width: '100%' }} />}
    >
      <View style={styles.container}>
        <View style={[ styles.statusBanner, { backgroundColor: colors.accentLight, borderColor: colors.border } ]}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={[ styles.statusTitle, { color: colors.text } ]}>
              Current plan: {SUBSCRIPTION_PLANS[ currentTier ].name}
            </Text>
            <Text style={[ styles.statusSub, { color: colors.textSecondary } ]}>
              {BILLING_CONFIGURATION.setupMessage}
            </Text>
          </View>
        </View>

        {(['free', 'premium'] as const).map( ( tier ) => {
          const plan = SUBSCRIPTION_PLANS[ tier ];
          const active = currentTier === tier;
          return (
            <Card
              key={plan.id}
              variant="outlined"
              style={[
                styles.planCard,
                active ? { borderColor: colors.accent } : undefined,
              ]}
            >
              <View style={styles.planHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[ styles.planTitle, { color: colors.text } ]}>{plan.name}</Text>
                  <Text style={[ styles.planTagline, { color: colors.textSecondary } ]}>{plan.tagline}</Text>
                </View>
                <View
                  style={[
                    styles.priceBadge,
                    { backgroundColor: active ? colors.accentLight : colors.surfaceSecondary },
                  ]}
                >
                  <Text style={[ styles.priceText, { color: active ? colors.accent : colors.textSecondary } ]}>
                    {active ? 'Current' : plan.priceLabel}
                  </Text>
                </View>
              </View>
              <View style={styles.featureList}>
                {plan.highlights.map( ( item ) => (
                  <View key={item} style={styles.featureRow}>
                    <Ionicons
                      name={tier === 'premium' ? 'sparkles-outline' : 'checkmark-circle-outline'}
                      size={16}
                      color={colors.accent}
                    />
                    <Text style={[ styles.featureText, { color: colors.text } ]}>{item}</Text>
                  </View>
                ) )}
              </View>
            </Card>
          );
        } )}

        <View style={styles.actionRow}>
          <View style={styles.actionBtn}>
            <Button
              title={currentTier === 'premium' ? 'Manage Plan' : 'Upgrade (Play Store)'}
              onPress={() => handleStoreAction( 'upgrade' )}
              style={{ width: '100%' }}
            />
          </View>
          <View style={styles.actionBtn}>
            <Button
              title="Restore Purchases"
              variant="outline"
              onPress={() => handleStoreAction( 'restore' )}
              style={{ width: '100%' }}
            />
          </View>
        </View>
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create( {
  container: {
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  statusTitle: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  statusSub: {
    fontSize: Typography.fontSize.xs,
    lineHeight: 18,
    marginTop: 2,
  },
  planCard: {
    padding: Spacing.base,
    gap: Spacing.sm,
  },
  planHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  planTitle: {
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
  },
  planTagline: {
    fontSize: Typography.fontSize.xs,
    marginTop: 2,
  },
  priceBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  priceText: {
    fontSize: 11,
    fontWeight: '700',
  },
  featureList: {
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  featureText: {
    flex: 1,
    fontSize: Typography.fontSize.xs,
    lineHeight: 18,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  actionBtn: {
    flex: 1,
  },
} );
