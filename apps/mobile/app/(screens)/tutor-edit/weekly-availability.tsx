import { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { theme } from '../../../src/theme';
import { PrimaryButton, BackButton } from '../../../src/components';
import { api } from '../../../src/api/client';
import type { ApiSuccessResponse, TutorAvailability } from '@studyhall/shared';

const DAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// Mon=1 … Sat=6, Sun=0
const DAY_DOW = [1, 2, 3, 4, 5, 6, 0];
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
];

function formatHour(h: number): string {
  if (h === 12) return '12 PM';
  if (h < 12) return `${h} AM`;
  return `${h - 12} PM`;
}

type GridKey = string;

interface SaveAvailabilityPayload {
  slots: Array<{ day_of_week: number; start_time: string; end_time: string }>;
  timezone: string;
}

export default function WeeklyAvailabilityScreen() {
  const queryClient = useQueryClient();

  const [selectedSlots, setSelectedSlots] = useState<Set<GridKey>>(new Set());
  const [timezone, setTimezone] = useState('America/New_York');
  const [tzDropdownOpen, setTzDropdownOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['tutor-availability'],
    queryFn: () =>
      api.get<ApiSuccessResponse<{ availability: TutorAvailability[]; timezone: string }>>(
        '/tutors/me/availability'
      ),
  });

  // Pre-populate grid from API data
  useEffect(() => {
    if (!data?.data) return;
    const slots = data.data.availability;
    const tz = data.data.timezone ?? 'America/New_York';
    setTimezone(tz);
    const keys = new Set<GridKey>();
    slots.forEach((slot) => {
      const hour = parseInt(slot.start_time.split(':')[0], 10);
      keys.add(`${slot.day_of_week}-${hour}`);
    });
    setSelectedSlots(keys);
  }, [data]);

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
    setIsDirty(true);
  };

  const handleSelectAll = () => {
    const all = new Set<GridKey>();
    DAY_DOW.forEach((dow) => {
      HOURS.forEach((hour) => {
        all.add(`${dow}-${hour}`);
      });
    });
    setSelectedSlots(all);
    setIsDirty(true);
  };

  const handleClearAll = () => {
    setSelectedSlots(new Set());
    setIsDirty(true);
  };

  const saveMutation = useMutation({
    mutationFn: (payload: SaveAvailabilityPayload) =>
      api.put<ApiSuccessResponse<{ message: string }>>('/tutors/me/availability', payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tutor-availability'] });
      setIsDirty(false);
      Alert.alert('Saved', 'Your availability has been updated.');
    },
    onError: (err: Error) => {
      Alert.alert('Save Failed', err.message ?? 'Please try again.');
    },
  });

  const handleSave = () => {
    const slots = Array.from(selectedSlots).map((key) => {
      const [dow, hour] = key.split('-').map(Number);
      return {
        day_of_week: dow,
        start_time: `${String(hour).padStart(2, '0')}:00`,
        end_time: `${String(hour + 1).padStart(2, '0')}:00`,
      };
    });
    saveMutation.mutate({ slots, timezone });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <BackButton onPress={() => router.back()} />

        <Text style={styles.title}>Weekly Availability</Text>
        <Text style={styles.subtitle}>
          Tap cells to toggle available time slots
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
                    setIsDirty(true);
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

        {/* Tip */}
        <View style={styles.tipCard}>
          <Ionicons name="information-circle-outline" size={18} color={theme.colors.primary} />
          <Text style={styles.tipText}>
            Set blocks of at least 1 hour of availability to be bookable by parents.
          </Text>
        </View>

        {/* Grid */}
        {isLoading ? (
          <View style={styles.loadingCard}>
            <Text style={styles.loadingText}>Loading availability...</Text>
          </View>
        ) : (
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
                      style={[
                        styles.gridCell,
                        isSelected ? styles.gridCellActive : styles.gridCellInactive,
                      ]}
                      onPress={() => toggleSlot(dow, hour)}
                      activeOpacity={0.7}
                    />
                  );
                })}
              </View>
            ))}
          </View>
        )}

        {/* Actions */}
        <View style={styles.gridActions}>
          <TouchableOpacity onPress={handleSelectAll} style={styles.gridActionBtn}>
            <Text style={styles.gridActionText}>Select All</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleClearAll} style={styles.gridActionBtn}>
            <Text style={[styles.gridActionText, { color: theme.colors.error }]}>Clear All</Text>
          </TouchableOpacity>
        </View>

        {/* Selected slots count */}
        <View style={styles.slotCountRow}>
          <Ionicons name="time-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.slotCountText}>
            {selectedSlots.size} hour{selectedSlots.size !== 1 ? 's' : ''} selected per week
          </Text>
        </View>

        <View style={styles.buttonWrapper}>
          <PrimaryButton
            label="Save Changes"
            onPress={handleSave}
            disabled={!isDirty || selectedSlots.size === 0}
            loading={saveMutation.isPending}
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
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.sm,
    marginTop: theme.spacing.md,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing['2xl'],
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
  loadingCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing['2xl'],
    alignItems: 'center',
    marginBottom: theme.spacing['2xl'],
  },
  loadingText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textTertiary,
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
    marginBottom: theme.spacing.lg,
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
  slotCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing['2xl'],
  },
  slotCountText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  buttonWrapper: {},
});
