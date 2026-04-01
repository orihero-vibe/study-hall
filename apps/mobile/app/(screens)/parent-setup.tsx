import { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { theme } from '../../src/theme';
import {
  BackButton,
  PrimaryButton,
  SecondaryButton,
  SubjectChip,
} from '../../src/components';
import { parentEndpoints } from '../../src/api/endpoints/parents';

const GRADES = ['K', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const SUBJECT_OPTIONS = [
  'Math',
  'Reading',
  'Writing',
  'Science',
  'History',
  'English',
  'Spanish',
  'French',
  'SAT Prep',
  'ACT Prep',
  'Algebra',
  'Geometry',
  'Biology',
  'Chemistry',
  'Physics',
];

interface StudentDraft {
  full_name: string;
  grade: string;
  subjects: string[];
}

function GradeSelector({
  value,
  onChange,
}: {
  value: string;
  onChange: (grade: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <View style={gradeStyles.container}>
      <TouchableOpacity
        style={gradeStyles.selector}
        onPress={() => setOpen(!open)}
        activeOpacity={0.8}
      >
        <Text
          style={[
            gradeStyles.selectorText,
            !value && gradeStyles.placeholder,
          ]}
        >
          {value ? `Grade ${value}` : 'Select Grade'}
        </Text>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={theme.colors.textSecondary}
        />
      </TouchableOpacity>
      {open ? (
        <View style={gradeStyles.dropdown}>
          <ScrollView
            style={gradeStyles.dropdownScroll}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            {GRADES.map((g) => (
              <TouchableOpacity
                key={g}
                style={[
                  gradeStyles.dropdownItem,
                  value === g && gradeStyles.dropdownItemSelected,
                ]}
                onPress={() => {
                  onChange(g);
                  setOpen(false);
                }}
              >
                <Text
                  style={[
                    gradeStyles.dropdownItemText,
                    value === g && gradeStyles.dropdownItemTextSelected,
                  ]}
                >
                  {g === 'K' ? 'Kindergarten' : `Grade ${g}`}
                </Text>
                {value === g ? (
                  <Ionicons
                    name="checkmark"
                    size={16}
                    color={theme.colors.primary}
                  />
                ) : null}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const gradeStyles = StyleSheet.create({
  container: {
    position: 'relative',
    zIndex: 10,
    marginBottom: theme.spacing.md,
  },
  selector: {
    height: 44,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectorText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
  },
  placeholder: {
    color: theme.colors.textTertiary,
  },
  dropdown: {
    position: 'absolute',
    top: 48,
    left: 0,
    right: 0,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadows.elevated,
    zIndex: 20,
  },
  dropdownScroll: {
    maxHeight: 200,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  dropdownItemSelected: {
    backgroundColor: theme.colors.sectionBg,
  },
  dropdownItemText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
  },
  dropdownItemTextSelected: {
    color: theme.colors.primary,
    fontWeight: '600',
  },
});

function StudentCard({
  index,
  student,
  onChange,
  onRemove,
  canRemove,
}: {
  index: number;
  student: StudentDraft;
  onChange: (draft: StudentDraft) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  return (
    <View style={cardStyles.card}>
      <View style={cardStyles.cardHeader}>
        <View style={cardStyles.numberBadge}>
          <Text style={cardStyles.numberText}>{index + 1}</Text>
        </View>
        <Text style={cardStyles.cardTitle}>Child {index + 1}</Text>
        {canRemove ? (
          <TouchableOpacity onPress={onRemove} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close-circle" size={22} color={theme.colors.textTertiary} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Full Name */}
      <Text style={cardStyles.fieldLabel}>Full Name</Text>
      <View style={cardStyles.inputWrapper}>
        <Text
          style={[
            cardStyles.inputText,
            !student.full_name && cardStyles.inputPlaceholder,
          ]}
          onPress={() => {}}
        >
          {student.full_name || ''}
        </Text>
      </View>
      <NameInput
        value={student.full_name}
        onChange={(v) => onChange({ ...student, full_name: v })}
      />

      {/* Grade */}
      <Text style={cardStyles.fieldLabel}>Grade</Text>
      <GradeSelector
        value={student.grade}
        onChange={(g) => onChange({ ...student, grade: g })}
      />

      {/* Subjects */}
      <Text style={cardStyles.fieldLabel}>Subjects</Text>
      <View style={cardStyles.chipsWrap}>
        {SUBJECT_OPTIONS.map((sub) => (
          <SubjectChip
            key={sub}
            label={sub}
            selected={student.subjects.includes(sub)}
            onPress={() => {
              const current = student.subjects;
              const updated = current.includes(sub)
                ? current.filter((s) => s !== sub)
                : [...current, sub];
              onChange({ ...student, subjects: updated });
            }}
          />
        ))}
      </View>
    </View>
  );
}

import { TextInput as RNTextInput } from 'react-native';

function NameInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <View style={nameStyles.wrapper}>
      <RNTextInput
        style={nameStyles.input}
        value={value}
        onChangeText={onChange}
        placeholder="Enter full name"
        placeholderTextColor={theme.colors.textTertiary}
        autoCapitalize="words"
      />
    </View>
  );
}

const nameStyles = StyleSheet.create({
  wrapper: {
    height: 44,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.lg,
    justifyContent: 'center',
    marginBottom: theme.spacing.md,
  },
  input: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
    padding: 0,
  },
});

const cardStyles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    marginBottom: theme.spacing.lg,
    ...theme.shadows.card,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  numberBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: {
    ...theme.typography.caption,
    color: theme.colors.surface,
    fontWeight: '700',
  },
  cardTitle: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
    flex: 1,
  },
  fieldLabel: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    fontWeight: '500',
    marginBottom: theme.spacing.xs,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  inputWrapper: {
    display: 'none',
  },
  inputText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
  },
  inputPlaceholder: {
    color: theme.colors.textTertiary,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});

const emptyStudent = (): StudentDraft => ({
  full_name: '',
  grade: '',
  subjects: [],
});

export default function ParentSetupScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [students, setStudents] = useState<StudentDraft[]>([emptyStudent()]);
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const createMutation = useMutation({
    mutationFn: (student: StudentDraft) =>
      parentEndpoints.createStudent({
        full_name: student.full_name,
        grade: student.grade,
        subjects: student.subjects,
      }),
  });

  const handleAddChild = () => {
    if (students.length < 3) {
      setStudents((prev) => [...prev, emptyStudent()]);
    }
  };

  const handleRemoveChild = (index: number) => {
    setStudents((prev) => prev.filter((_, i) => i !== index));
  };

  const handleChangeStudent = (index: number, draft: StudentDraft) => {
    setStudents((prev) => prev.map((s, i) => (i === index ? draft : s)));
  };

  const handleContinue = async () => {
    const filledStudents = students.filter((s) => s.full_name.trim() !== '');
    if (filledStudents.length === 0) {
      Alert.alert('Add a Child', 'Please add at least one child to continue.');
      return;
    }

    const invalid = filledStudents.find((s) => !s.grade);
    if (invalid) {
      Alert.alert('Select Grade', `Please select a grade for ${invalid.full_name}.`);
      return;
    }

    setIsSaving(true);
    try {
      await Promise.all(filledStudents.map((s) => createMutation.mutateAsync(s)));
      await queryClient.invalidateQueries({ queryKey: ['students'] });
      setSaved(true);
    } catch {
      Alert.alert('Error', 'Failed to save student profiles. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSkip = () => {
    router.replace('/(tabs)/home');
  };

  if (saved) {
    return (
      <SafeAreaView style={[styles.safeArea, styles.successBg]}>
        <View style={styles.successContent}>
          <View style={styles.successIconCircle}>
            <Ionicons name="checkmark" size={48} color={theme.colors.surface} />
          </View>
          <Text style={styles.successTitle}>Profile Created!</Text>
          <Text style={styles.successSubtitle}>
            Your children have been added to your account.
          </Text>
          <View style={styles.studentSummaryList}>
            {students
              .filter((s) => s.full_name.trim())
              .map((s, i) => (
                <View key={i} style={styles.studentSummaryItem}>
                  <View style={styles.studentSummaryAvatar}>
                    <Text style={styles.studentSummaryInitial}>
                      {s.full_name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View>
                    <Text style={styles.studentSummaryName}>{s.full_name}</Text>
                    <Text style={styles.studentSummaryGrade}>Grade {s.grade}</Text>
                  </View>
                </View>
              ))}
          </View>
          <TouchableOpacity
            style={styles.successButton}
            onPress={() => router.replace('/(tabs)/home')}
            activeOpacity={0.9}
          >
            <Text style={styles.successButtonText}>Go to Home</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <View style={styles.stepIndicator}>
          <Text style={styles.stepText}>Step 1 of 3</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Add your children</Text>
        <Text style={styles.subtitle}>
          Up to 3 children can be added. Add subjects they need help with.
        </Text>

        {students.map((student, index) => (
          <StudentCard
            key={index}
            index={index}
            student={student}
            onChange={(draft) => handleChangeStudent(index, draft)}
            onRemove={() => handleRemoveChild(index)}
            canRemove={students.length > 1}
          />
        ))}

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
            loading={isSaving}
            disabled={isSaving}
          />
          <TouchableOpacity onPress={handleSkip} style={styles.skipLink}>
            <Text style={styles.skipText}>Skip this step</Text>
          </TouchableOpacity>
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
  successBg: {
    backgroundColor: theme.colors.primary,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.sm,
  },
  stepIndicator: {
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.pill,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.xs,
  },
  stepText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingBottom: theme.spacing['4xl'],
    paddingTop: theme.spacing.lg,
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.sm,
  },
  subtitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing['2xl'],
  },
  addChildBtn: {
    marginBottom: theme.spacing['2xl'],
  },
  bottomActions: {
    gap: theme.spacing.lg,
  },
  skipLink: {
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
  },
  skipText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  // Success state
  successContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing['2xl'],
  },
  successIconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing['2xl'],
  },
  successTitle: {
    ...theme.typography.h1,
    color: theme.colors.surface,
    marginBottom: theme.spacing.sm,
  },
  successSubtitle: {
    ...theme.typography.body,
    color: 'rgba(255,255,255,0.85)',
    textAlign: 'center',
    marginBottom: theme.spacing['3xl'],
  },
  studentSummaryList: {
    width: '100%',
    gap: theme.spacing.md,
    marginBottom: theme.spacing['3xl'],
  },
  studentSummaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  studentSummaryAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studentSummaryInitial: {
    ...theme.typography.h3,
    color: theme.colors.surface,
  },
  studentSummaryName: {
    ...theme.typography.body,
    color: theme.colors.surface,
    fontWeight: '600',
  },
  studentSummaryGrade: {
    ...theme.typography.caption,
    color: 'rgba(255,255,255,0.8)',
  },
  successButton: {
    width: '100%',
    height: 56,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successButtonText: {
    ...theme.typography.button,
    color: theme.colors.primary,
  },
});
