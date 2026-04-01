import { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  TextInput as RNTextInput,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { theme } from '../../../src/theme';
import { PrimaryButton } from '../../../src/components';

const TOTAL_STEPS = 5;
const CURRENT_STEP = 2;

const GRADE_LEVELS = ['Elementary', 'Middle School', 'High School', 'College'];

const SUBJECTS = [
  'Math',
  'Biology',
  'English',
  'History',
  'Chemistry',
  'Literature',
  'SAT Prep',
  'Physics',
  'Writing',
  'Algebra',
  'Geometry',
  'Calculus',
];

const SUPPORT_CATEGORIES = [
  'Homework Help',
  'Study Skills',
  'Test Prep',
  'ESL/ELL Support',
];

interface SelectableChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
}

function SelectableChip({ label, selected, onPress }: SelectableChipProps) {
  return (
    <TouchableOpacity
      style={[styles.chip, selected ? styles.chipSelected : styles.chipDefault]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <Text style={[styles.chipText, selected ? styles.chipTextSelected : styles.chipTextDefault]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export default function SubjectsScreen() {
  const params = useLocalSearchParams<{
    education: string;
    bio: string;
    photoUri: string;
  }>();

  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [selectedSupport, setSelectedSupport] = useState<string[]>([]);
  const [rateFocused, setRateFocused] = useState(false);
  const [rate, setRate] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const toggleItem = (
    item: string,
    list: string[],
    setList: (v: string[]) => void
  ) => {
    if (list.includes(item)) {
      setList(list.filter((x) => x !== item));
    } else {
      setList([...list, item]);
    }
  };

  const handleRateChange = (text: string) => {
    // Allow only digits
    const cleaned = text.replace(/[^0-9]/g, '');
    setRate(cleaned);
  };

  const handleContinue = () => {
    setIsSubmitting(true);
    router.push({
      pathname: '/(screens)/tutor-setup/availability',
      params: {
        ...params,
        grades: JSON.stringify(selectedGrades),
        subjects: JSON.stringify([...selectedSubjects, ...selectedSupport]),
        hourlyRate: rate,
      },
    });
    setIsSubmitting(false);
  };

  const canContinue =
    selectedGrades.length > 0 &&
    selectedSubjects.length > 0 &&
    rate.length > 0 &&
    parseInt(rate, 10) > 0;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Progress bar */}
        <View style={styles.progressRow}>
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <View
              key={i}
              style={[
                styles.progressSegment,
                i < CURRENT_STEP ? styles.progressActive : styles.progressInactive,
              ]}
            />
          ))}
        </View>
        <Text style={styles.stepLabel}>Step {CURRENT_STEP} of {TOTAL_STEPS}</Text>

        <Text style={styles.title}>What do you teach?</Text>
        <Text style={styles.subtitle}>Select your subjects and set your rate</Text>

        {/* Grade levels */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>Grade Level</Text>
          <View style={styles.chipRow}>
            {GRADE_LEVELS.map((grade) => (
              <SelectableChip
                key={grade}
                label={grade}
                selected={selectedGrades.includes(grade)}
                onPress={() => toggleItem(grade, selectedGrades, setSelectedGrades)}
              />
            ))}
          </View>
        </View>

        {/* Subjects */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>Subjects</Text>
          <View style={styles.chipGrid}>
            {SUBJECTS.map((subject) => (
              <SelectableChip
                key={subject}
                label={subject}
                selected={selectedSubjects.includes(subject)}
                onPress={() => toggleItem(subject, selectedSubjects, setSelectedSubjects)}
              />
            ))}
          </View>
        </View>

        {/* General support */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>General Support</Text>
          <View style={styles.chipGrid}>
            {SUPPORT_CATEGORIES.map((cat) => (
              <SelectableChip
                key={cat}
                label={cat}
                selected={selectedSupport.includes(cat)}
                onPress={() => toggleItem(cat, selectedSupport, setSelectedSupport)}
              />
            ))}
          </View>
        </View>

        {/* Hourly rate */}
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionLabel}>Hourly Rate</Text>
          <View
            style={[
              styles.rateInputWrapper,
              { borderColor: rateFocused ? theme.colors.primary : theme.colors.border },
            ]}
          >
            <Text style={styles.currencyPrefix}>$</Text>
            <RNTextInput
              style={styles.rateInput}
              placeholder="0"
              placeholderTextColor={theme.colors.textTertiary}
              value={rate}
              onChangeText={handleRateChange}
              keyboardType="number-pad"
              onFocus={() => setRateFocused(true)}
              onBlur={() => setRateFocused(false)}
            />
            <Text style={styles.rateUnit}>/hr</Text>
          </View>
        </View>

        <View style={styles.buttonWrapper}>
          <PrimaryButton
            label="Continue"
            onPress={handleContinue}
            disabled={!canContinue}
            loading={isSubmitting}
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
    paddingTop: theme.spacing['2xl'],
    paddingBottom: theme.spacing['4xl'],
  },
  progressRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.sm,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: theme.borderRadius.pill,
  },
  progressActive: {
    backgroundColor: theme.colors.primary,
  },
  progressInactive: {
    backgroundColor: theme.colors.border,
  },
  stepLabel: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xl,
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.sm,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing['3xl'],
  },
  sectionBlock: {
    marginBottom: theme.spacing['2xl'],
  },
  sectionLabel: {
    ...theme.typography.bodySmall,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.md,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  chip: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.pill,
    borderWidth: 1.5,
  },
  chipDefault: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
  },
  chipSelected: {
    backgroundColor: theme.colors.sectionBg,
    borderColor: theme.colors.primary,
  },
  chipText: {
    ...theme.typography.bodySmall,
    fontWeight: '500',
  },
  chipTextDefault: {
    color: theme.colors.textSecondary,
  },
  chipTextSelected: {
    color: theme.colors.primary,
  },
  rateInputWrapper: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.lg,
  },
  currencyPrefix: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '500',
    marginRight: theme.spacing.xs,
  },
  rateInput: {
    flex: 1,
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    paddingVertical: 0,
  },
  rateUnit: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    marginLeft: theme.spacing.xs,
  },
  buttonWrapper: {
    marginTop: theme.spacing['2xl'],
  },
});
