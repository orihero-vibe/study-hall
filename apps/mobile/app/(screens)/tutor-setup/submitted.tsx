import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { SecondaryButton } from '../../../src/components';

interface StatusItemProps {
  icon: 'checkmark-circle' | 'time-outline' | 'ellipse-outline';
  iconColor: string;
  label: string;
  status: string;
  statusColor: string;
}

function StatusItem({ icon, iconColor, label, status, statusColor }: StatusItemProps) {
  return (
    <View style={statusStyles.row}>
      <Ionicons name={icon} size={20} color={iconColor} />
      <Text style={statusStyles.label}>{label}</Text>
      <Text style={[statusStyles.status, { color: statusColor }]}>{status}</Text>
    </View>
  );
}

const statusStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
    gap: theme.spacing.md,
  },
  label: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    flex: 1,
  },
  status: {
    ...theme.typography.bodySmall,
    fontWeight: '700',
  },
});

export default function SubmittedScreen() {
  const handleGoHome = () => {
    router.replace('/(tabs)/home');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Success icon */}
        <View style={styles.iconWrap}>
          <View style={styles.iconCircleOuter}>
            <View style={styles.iconCircleInner}>
              <Ionicons name="checkmark" size={40} color={theme.colors.surface} />
            </View>
          </View>
        </View>

        <Text style={styles.title}>Profile Submitted!</Text>
        <Text style={styles.subtitle}>
          You have successfully passed verification!
        </Text>

        {/* Status checklist */}
        <View style={styles.statusCard}>
          <StatusItem
            icon="checkmark-circle"
            iconColor={theme.colors.success}
            label="Profile Submitted"
            status="APPROVED"
            statusColor={theme.colors.success}
          />
          <StatusItem
            icon="checkmark-circle"
            iconColor={theme.colors.success}
            label="Credentials"
            status="REVIEW"
            statusColor={theme.colors.warning}
          />
          <StatusItem
            icon="ellipse-outline"
            iconColor={theme.colors.textTertiary}
            label="Profile Activation"
            status="PENDING"
            statusColor={theme.colors.textSecondary}
          />
        </View>

        <Text style={styles.noteText}>
          Our team will review your credentials within 2-3 business days. You'll receive
          an email notification when your profile is activated.
        </Text>

        <SecondaryButton label="Home Page" onPress={handleGoHome} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing['4xl'],
    paddingBottom: theme.spacing['4xl'],
  },
  iconWrap: {
    marginBottom: theme.spacing['3xl'],
  },
  iconCircleOuter: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleInner: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: theme.colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.md,
    textAlign: 'center',
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing['3xl'],
  },
  statusCard: {
    width: '100%',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing['2xl'],
    paddingVertical: theme.spacing.lg,
    marginBottom: theme.spacing['2xl'],
    ...theme.shadows.card,
  },
  noteText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing['3xl'],
    lineHeight: 20,
  },
});
