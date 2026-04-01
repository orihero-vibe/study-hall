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
import { BackButton, PrimaryButton, SecondaryButton } from '../../../src/components';
import { parentEndpoints } from '../../../src/api/endpoints/parents';
import type { StudentProfile } from '@studyhall/shared';

const GRADE_LABELS: Record<string, string> = {
  K: 'Kindergarten',
};
function gradeLabel(grade: string): string {
  return GRADE_LABELS[grade] ?? `Grade ${grade}`;
}

export default function StudentSelectScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    tutorId: string;
    tutorName: string;
  }>();
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['students'],
    queryFn: () => parentEndpoints.getStudents(),
  });

  const students: StudentProfile[] = data?.data ?? [];

  const handleContinue = () => {
    if (!selectedStudentId) return;
    router.push({
      pathname: '/(screens)/booking/subject-select',
      params: {
        tutorId: params.tutorId,
        tutorName: params.tutorName,
        studentId: selectedStudentId,
      },
    });
  };

  const handleAddChild = () => {
    router.push('/(screens)/parent-setup');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <View style={styles.stepPill}>
          <Text style={styles.stepText}>Step 1 of 5</Text>
        </View>
        <View style={styles.topBarRight} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Who is attending?</Text>
        <Text style={styles.subtitle}>
          Select the child who will attend this session.
        </Text>

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : isError ? (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>Failed to load students.</Text>
          </View>
        ) : students.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons
              name="people-outline"
              size={40}
              color={theme.colors.textTertiary}
            />
            <Text style={styles.emptyText}>No students added yet</Text>
            <Text style={styles.emptySubtext}>
              Add a child to your account to book a session.
            </Text>
          </View>
        ) : (
          <View style={styles.studentList}>
            {students.map((student) => {
              const subjects: string[] = (() => {
                try {
                  return JSON.parse(student.subjects) as string[];
                } catch {
                  return [];
                }
              })();
              const isSelected = selectedStudentId === student.id;

              return (
                <TouchableOpacity
                  key={student.id}
                  style={[
                    styles.studentCard,
                    isSelected && styles.studentCardSelected,
                  ]}
                  onPress={() => setSelectedStudentId(student.id)}
                  activeOpacity={0.8}
                >
                  <View style={styles.studentAvatar}>
                    <Text style={styles.studentAvatarText}>
                      {student.full_name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.studentInfo}>
                    <Text style={styles.studentName}>{student.full_name}</Text>
                    <Text style={styles.studentGrade}>
                      {gradeLabel(student.grade)}
                    </Text>
                    {subjects.length > 0 ? (
                      <Text style={styles.studentSubjects}>
                        {subjects.slice(0, 3).join(', ')}
                        {subjects.length > 3 ? ` +${subjects.length - 3}` : ''}
                      </Text>
                    ) : null}
                  </View>
                  <View
                    style={[
                      styles.radioOuter,
                      isSelected && styles.radioOuterSelected,
                    ]}
                  >
                    {isSelected ? (
                      <View style={styles.radioDot} />
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {students.length < 3 ? (
          <SecondaryButton
            label="+ Add Child"
            onPress={handleAddChild}
            style={styles.addChildBtn}
          />
        ) : null}

        <View style={styles.bottomActions}>
          <PrimaryButton
            label="Continue"
            onPress={handleContinue}
            disabled={!selectedStudentId}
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
    gap: theme.spacing.sm,
  },
  emptyText: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
  },
  emptySubtext: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  studentList: {
    gap: theme.spacing.md,
    marginBottom: theme.spacing['2xl'],
  },
  studentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    borderWidth: 2,
    borderColor: 'transparent',
    ...theme.shadows.card,
    gap: theme.spacing.md,
  },
  studentCardSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: '#F0F4FF',
  },
  studentAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studentAvatarText: {
    ...theme.typography.h3,
    color: theme.colors.primary,
  },
  studentInfo: {
    flex: 1,
    gap: 2,
  },
  studentName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  studentGrade: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  studentSubjects: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterSelected: {
    borderColor: theme.colors.primary,
  },
  radioDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: theme.colors.primary,
  },
  addChildBtn: {
    marginBottom: theme.spacing['2xl'],
  },
  bottomActions: {
    gap: theme.spacing.lg,
  },
});
