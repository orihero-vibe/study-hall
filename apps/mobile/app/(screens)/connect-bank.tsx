import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Alert,
  Linking,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useMutation } from '@tanstack/react-query';
import { theme } from '../../src/theme';
import { PrimaryButton, BackButton } from '../../src/components';
import { api } from '../../src/api/client';
import type { ApiSuccessResponse } from '@studyhall/shared';

interface StripeOnboardingResponse {
  url: string;
}

const REQUIREMENTS = [
  { icon: 'card-outline' as const, label: 'Government-issued ID' },
  { icon: 'business-outline' as const, label: 'Bank account details' },
  { icon: 'lock-closed-outline' as const, label: 'SSN (last 4 digits)' },
];

export default function ConnectBankScreen() {
  const [isLoading, setIsLoading] = useState(false);

  const onboardingMutation = useMutation({
    mutationFn: () =>
      api.post<ApiSuccessResponse<StripeOnboardingResponse>>('/payments/stripe-connect/onboarding'),
    onSuccess: async (res) => {
      const url = res.data.url;
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Error', 'Could not open Stripe onboarding page.');
      }
      setIsLoading(false);
    },
    onError: (err: Error) => {
      Alert.alert('Connection Failed', err.message ?? 'Please try again.');
      setIsLoading(false);
    },
  });

  const handleContinue = () => {
    setIsLoading(true);
    onboardingMutation.mutate();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Back */}
        <BackButton onPress={() => router.back()} />

        {/* Shield icon */}
        <View style={styles.iconSection}>
          <View style={styles.shieldWrap}>
            <Ionicons name="shield-checkmark" size={48} color={theme.colors.primary} />
          </View>
        </View>

        <Text style={styles.title}>Set up your payouts</Text>
        <Text style={styles.subtitle}>
          You'll be redirected to Stripe to securely connect your bank account.
        </Text>

        {/* What you'll need */}
        <View style={styles.requirementsCard}>
          <Text style={styles.requirementsTitle}>What you'll need</Text>
          {REQUIREMENTS.map((req) => (
            <View key={req.label} style={styles.requirementRow}>
              <View style={styles.checkCircle}>
                <Ionicons name="checkmark" size={14} color={theme.colors.success} />
              </View>
              <View style={styles.requirementIconWrap}>
                <Ionicons name={req.icon} size={18} color={theme.colors.textSecondary} />
              </View>
              <Text style={styles.requirementLabel}>{req.label}</Text>
            </View>
          ))}
        </View>

        {/* Security note */}
        <View style={styles.securityNote}>
          <Ionicons name="lock-closed" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.securityText}>
            Your information is encrypted and secured by Stripe
          </Text>
        </View>

        {/* Stripe branding note */}
        <View style={styles.stripeBadge}>
          <Ionicons name="card-outline" size={16} color={theme.colors.textTertiary} />
          <Text style={styles.stripeBadgeText}>Powered by Stripe Connect</Text>
        </View>

        <View style={styles.buttonWrapper}>
          <PrimaryButton
            label="Continue"
            onPress={handleContinue}
            loading={isLoading || onboardingMutation.isPending}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing['4xl'],
  },
  iconSection: {
    alignItems: 'center',
    marginTop: theme.spacing['3xl'],
    marginBottom: theme.spacing['3xl'],
  },
  shieldWrap: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginBottom: theme.spacing.md,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing['3xl'],
  },
  requirementsCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['2xl'],
    marginBottom: theme.spacing['2xl'],
    ...theme.shadows.card,
  },
  requirementsTitle: {
    ...theme.typography.body,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.lg,
  },
  requirementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  requirementIconWrap: {
    width: 24,
    alignItems: 'center',
  },
  requirementLabel: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    flex: 1,
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  securityText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  stripeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.xs,
    marginBottom: theme.spacing['3xl'],
  },
  stripeBadgeText: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
  },
  buttonWrapper: {
    marginTop: 'auto',
  },
});
