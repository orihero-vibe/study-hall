import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { theme } from '../../../src/theme';
import { BackButton, PrimaryButton } from '../../../src/components';
import { tutorEndpoints } from '../../../src/api/endpoints/tutors';

const SUBJECT_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  math: 'calculator-outline',
  algebra: 'calculator-outline',
  geometry: 'shapes-outline',
  science: 'flask-outline',
  biology: 'leaf-outline',
  chemistry: 'flask-outline',
  physics: 'planet-outline',
  english: 'book-outline',
  reading: 'book-outline',
  writing: 'pencil-outline',
  history: 'library-outline',
  spanish: 'chatbubble-outline',
  french: 'chatbubble-outline',
  'sat prep': 'ribbon-outline',
  'act prep': 'ribbon-outline',
};

function getSubjectIcon(subject: string): keyof typeof Ionicons.glyphMap {
  return SUBJECT_ICONS[subject.toLowerCase()] ?? 'school-outline';
}

function formatRate(cents: number): string {
  return `$${Math.round(cents / 100)}/hr`;
}

export default function SubjectSelectScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    tutorId: string;
    tutorName: string;
    studentId: string;
  }>();
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['tutor', params.tutorId],
    queryFn: () => tutorEndpoints.getById(params.tutorId),
    enabled: !!params.tutorId,
  });

  const tutor = data?.data;
  const subjects: string[] = tutor?.subjects ?? [];
  const subjectRates = tutor?.subject_rates ?? [];

  const getRateForSubject = (sub: string): number => {
    const match = subjectRates.find(
      (sr) => sr.subject.toLowerCase() === sub.toLowerCase()
    );
    return match?.rate_cents ?? tutor?.hourly_rate_cents ?? 0;
  };

  const handleContinue = () => {
    if (!selectedSubject) return;
    router.push({
      pathname: '/(screens)/booking/time-select',
      params: {
        tutorId: params.tutorId,
        tutorName: params.tutorName,
        studentId: params.studentId,
        subject: selectedSubject,
        rateCents: String(getRateForSubject(selectedSubject)),
      },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <View style={styles.stepPill}>
          <Text style={styles.stepText}>Step 2 of 5</Text>
        </View>
        <View style={styles.topBarRight} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Choose your subject</Text>
        <Text style={styles.subtitle}>
          Select the right subject your child would like to study with{' '}
          {params.tutorName ?? 'this tutor'}.
        </Text>

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : isError ? (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>Failed to load tutor subjects.</Text>
          </View>
        ) : subjects.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No subjects available for this tutor.</Text>
          </View>
        ) : (
          <View style={styles.subjectList}>
            {subjects.map((sub) => {
              const isSelected = selectedSubject === sub;
              const rate = getRateForSubject(sub);
              const icon = getSubjectIcon(sub);

              return (
                <TouchableOpacity
                  key={sub}
                  style={[
                    styles.subjectCard,
                    isSelected && styles.subjectCardSelected,
                  ]}
                  onPress={() => setSelectedSubject(sub)}
                  activeOpacity={0.8}
                >
                  <View
                    style={[
                      styles.subjectIconContainer,
                      isSelected && styles.subjectIconContainerSelected,
                    ]}
                  >
                    <Ionicons
                      name={icon}
                      size={24}
                      color={
                        isSelected ? theme.colors.surface : theme.colors.primary
                      }
                    />
                  </View>
                  <View style={styles.subjectInfo}>
                    <Text
                      style={[
                        styles.subjectName,
                        isSelected && styles.subjectNameSelected,
                      ]}
                    >
                      {sub}
                    </Text>
                    <Text
                      style={[
                        styles.subjectRate,
                        isSelected && styles.subjectRateSelected,
                      ]}
                    >
                      {formatRate(rate)}
                    </Text>
                  </View>
                  {isSelected ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={22}
                      color={theme.colors.primary}
                    />
                  ) : (
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={theme.colors.textTertiary}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <View style={styles.bottomActions}>
          <PrimaryButton
            label="Continue"
            onPress={handleContinue}
            disabled={!selectedSubject}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.sm,
  },
  stepPill: {
    flex: 1,
    alignItems: 'center',
  },
  stepText: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    fontWeight: '500',
    backgroundColor: theme.colors.divider,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.borderRadius.pill,
  },
  topBarRight: {
    width: 40,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing['4xl'],
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.sm,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing['2xl'],
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: theme.spacing['3xl'],
  },
  errorContainer: {
    alignItems: 'center',
    paddingVertical: theme.spacing['3xl'],
  },
  errorText: {
    ...theme.typography.body,
    color: theme.colors.error,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: theme.spacing['3xl'],
  },
  emptyText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  subjectList: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing['2xl'],
  },
  subjectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    borderWidth: 2,
    borderColor: 'transparent',
    gap: theme.spacing.md,
    ...theme.shadows.card,
  },
  subjectCardSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: '#F0F4FF',
  },
  subjectIconContainer: {
    width: 48,
    height: 48,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subjectIconContainerSelected: {
    backgroundColor: theme.colors.primary,
  },
  subjectInfo: {
    flex: 1,
    gap: 2,
  },
  subjectName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  subjectNameSelected: {
    color: theme.colors.primary,
  },
  subjectRate: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  subjectRateSelected: {
    color: theme.colors.primary,
  },
  bottomActions: {
    gap: theme.spacing.lg,
  },
});
