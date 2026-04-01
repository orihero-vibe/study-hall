import { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { PrimaryButton } from '../../../src/components';

const TOTAL_STEPS = 5;
const CURRENT_STEP = 3;

const DAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// day_of_week: 0=Sun…6=Sat — we show Mon-Sun so map: Mon=1,Tue=2,...,Sun=0
const DAY_DOW = [1, 2, 3, 4, 5, 6, 0];

const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

function formatHour(h: number): string {
  if (h === 12) return '12 PM';
  if (h < 12) return `${h} AM`;
  return `${h - 12} PM`;
}

// Grid key: "dow-hour"
type GridKey = string;

const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
];

export default function AvailabilityScreen() {
  const params = useLocalSearchParams<Record<string, string>>();

  const [timezone, setTimezone] = useState('America/New_York');
  const [tzDropdownOpen, setTzDropdownOpen] = useState(false);
  const [selectedSlots, setSelectedSlots] = useState<Set<GridKey>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);

  const toggleSlot = (dow: number, hour: number) => {
    const key = `${dow}-${hour}`;
    setSelectedSlots((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    const all = new Set<GridKey>();
    DAY_DOW.forEach((dow) => {
      HOURS.forEach((hour) => {
        all.add(`${dow}-${hour}`);
      });
    });
    setSelectedSlots(all);
  };

  const handleClearAll = () => {
    setSelectedSlots(new Set());
  };

  const handleContinue = () => {
    setIsSubmitting(true);
    // Convert grid selection to TutorAvailability-like objects
    const availabilitySlots: Array<{ day_of_week: number; start_time: string; end_time: string }> = [];
    DAY_DOW.forEach((dow) => {
      HOURS.forEach((hour) => {
        if (selectedSlots.has(`${dow}-${hour}`)) {
          availabilitySlots.push({
            day_of_week: dow,
            start_time: `${String(hour).padStart(2, '0')}:00`,
            end_time: `${String(hour + 1).padStart(2, '0')}:00`,
          });
        }
      });
    });

    router.push({
      pathname: '/(screens)/tutor-setup/credentials',
      params: {
        ...params,
        timezone,
        availability: JSON.stringify(availabilitySlots),
      },
    });
    setIsSubmitting(false);
  };

  const canContinue = selectedSlots.size > 0;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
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

        <Text style={styles.title}>Set your availability</Text>
        <Text style={styles.subtitle}>
          Choose the days and times that best fit your schedule to start working as a tutor
        </Text>

        {/* Timezone selector */}
        <View style={styles.tzContainer}>
          <Text style={styles.fieldLabel}>Timezone</Text>
          <TouchableOpacity
            style={styles.tzSelector}
            onPress={() => setTzDropdownOpen((v) => !v)}
            activeOpacity={0.8}
          >
            <Text style={styles.tzText}>{timezone}</Text>
            <Ionicons
              name={tzDropdownOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.textSecondary}
            />
          </TouchableOpacity>
          {tzDropdownOpen && (
            <View style={styles.tzDropdown}>
              {TIMEZONES.map((tz) => (
                <TouchableOpacity
                  key={tz}
                  style={styles.tzOption}
                  onPress={() => {
                    setTimezone(tz);
                    setTzDropdownOpen(false);
                  }}
                >
                  <Text
                    style={[
                      styles.tzOptionText,
                      tz === timezone && styles.tzOptionTextActive,
                    ]}
                  >
                    {tz}
                  </Text>
                  {tz === timezone && (
                    <Ionicons name="checkmark" size={16} color={theme.colors.primary} />
                  )}
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* Flip tip */}
        <View style={styles.tipCard}>
          <Ionicons name="information-circle-outline" size={18} color={theme.colors.primary} />
          <Text style={styles.tipText}>
            Set blocks of at least 1 hour of availability to be bookable by parents.
          </Text>
        </View>

        {/* Availability grid */}
        <View style={styles.gridContainer}>
          {/* Day headers */}
          <View style={styles.gridHeader}>
            <View style={styles.gridTimeLabel} />
            {DAY_HEADERS.map((day) => (
              <View key={day} style={styles.gridDayHeader}>
                <Text style={styles.gridDayText}>{day}</Text>
              </View>
            ))}
          </View>

          {/* Time rows */}
          {HOURS.map((hour) => (
            <View key={hour} style={styles.gridRow}>
              <View style={styles.gridTimeLabel}>
                <Text style={styles.gridTimeText}>{formatHour(hour)}</Text>
              </View>
              {DAY_DOW.map((dow) => {
                const key = `${dow}-${hour}`;
                const isSelected = selectedSlots.has(key);
                return (
                  <TouchableOpacity
                    key={dow}
                    style={[styles.gridCell, isSelected ? styles.gridCellActive : styles.gridCellInactive]}
                    onPress={() => toggleSlot(dow, hour)}
                    activeOpacity={0.7}
                  />
                );
              })}
            </View>
          ))}
        </View>

        {/* Select all / Clear all */}
        <View style={styles.gridActions}>
          <TouchableOpacity onPress={handleSelectAll} style={styles.gridActionBtn}>
            <Text style={styles.gridActionText}>Select All</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleClearAll} style={styles.gridActionBtn}>
            <Text style={[styles.gridActionText, { color: theme.colors.error }]}>Clear All</Text>
          </TouchableOpacity>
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
  tzContainer: {
    marginBottom: theme.spacing['2xl'],
    position: 'relative',
  },
  fieldLabel: {
    ...theme.typography.bodySmall,
    fontWeight: '500',
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.xs,
  },
  tzSelector: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.lg,
  },
  tzText: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
  },
  tzDropdown: {
    position: 'absolute',
    top: 76,
    left: 0,
    right: 0,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm,
    zIndex: 100,
    ...theme.shadows.card,
  },
  tzOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  tzOptionText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
  },
  tzOptionTextActive: {
    color: theme.colors.primary,
    fontWeight: '600',
  },
  tipCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.sm,
    padding: theme.spacing.md,
    marginBottom: theme.spacing['2xl'],
    gap: theme.spacing.sm,
  },
  tipText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    flex: 1,
  },
  gridContainer: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
    marginBottom: theme.spacing.lg,
  },
  gridHeader: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.divider,
  },
  gridTimeLabel: {
    width: 44,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: theme.colors.border,
  },
  gridDayHeader: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    borderRightWidth: 1,
    borderRightColor: theme.colors.border,
  },
  gridDayText: {
    ...theme.typography.caption,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  gridRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  gridTimeText: {
    fontSize: 9,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  gridCell: {
    flex: 1,
    height: 32,
    borderRightWidth: 1,
    borderRightColor: theme.colors.divider,
  },
  gridCellActive: {
    backgroundColor: theme.colors.primary,
  },
  gridCellInactive: {
    backgroundColor: theme.colors.surface,
  },
  gridActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: theme.spacing['2xl'],
  },
  gridActionBtn: {
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.lg,
  },
  gridActionText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  buttonWrapper: {
    marginTop: theme.spacing.md,
  },
});
