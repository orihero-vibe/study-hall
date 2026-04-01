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
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { theme } from '../../../src/theme';
import { BackButton, PrimaryButton } from '../../../src/components';
import { tutorEndpoints, type TutorAvailableSlot } from '../../../src/api/endpoints/tutors';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_LABELS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatTimeDisplay(time: string): string {
  const [hourStr, minStr] = time.split(':');
  const hour = parseInt(hourStr, 10);
  const min = minStr;
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour > 12 ? hour - 12 : hour === 0 ? 12 : hour;
  return `${displayHour}:${min} ${period}`;
}

function formatSelectedDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

export default function TimeSelectScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    tutorId: string;
    tutorName: string;
    studentId: string;
    subject: string;
    rateCents: string;
  }>();

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const [selectedDate, setSelectedDate] = useState<Date>(today);
  const [selectedSlot, setSelectedSlot] = useState<TutorAvailableSlot | null>(null);

  const dateKey = formatDateKey(selectedDate);

  const { data, isLoading } = useQuery({
    queryKey: ['tutor-slots', params.tutorId, dateKey],
    queryFn: () => tutorEndpoints.getAvailableSlots(params.tutorId, dateKey),
    enabled: !!params.tutorId,
  });

  const availableSlots: TutorAvailableSlot[] = data?.data ?? [];

  // Build 14-day calendar strip
  const calendarDays = useMemo(
    () => Array.from({ length: 14 }, (_, i) => addDays(today, i)),
    [today]
  );

  const handleContinue = () => {
    if (!selectedSlot) return;
    // Build ISO strings for start/end
    const startISO = `${selectedSlot.date}T${selectedSlot.start_time}:00`;
    const endISO = `${selectedSlot.date}T${selectedSlot.end_time}:00`;

    router.push({
      pathname: '/(screens)/booking/location-select',
      params: {
        tutorId: params.tutorId,
        tutorName: params.tutorName,
        studentId: params.studentId,
        subject: params.subject,
        rateCents: params.rateCents,
        scheduledStart: startISO,
        scheduledEnd: endISO,
        selectedDate: dateKey,
        selectedStartTime: selectedSlot.start_time,
        selectedEndTime: selectedSlot.end_time,
      },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <View style={styles.stepPill}>
          <Text style={styles.stepText}>Step 3 of 5</Text>
        </View>
        <View style={styles.topBarRight} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Tutor mini header */}
        <View style={styles.tutorMini}>
          <View style={styles.tutorMiniAvatar}>
            <Text style={styles.tutorMiniAvatarText}>
              {(params.tutorName ?? 'T').charAt(0).toUpperCase()}
            </Text>
          </View>
          <View>
            <Text style={styles.tutorMiniName}>{params.tutorName}</Text>
            <Text style={styles.tutorMiniSubject}>{params.subject}</Text>
          </View>
        </View>

        <Text style={styles.title}>Select a Time</Text>

        {/* Calendar strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.calendarStrip}
          style={styles.calendarScroll}
        >
          {calendarDays.map((day) => {
            const isSelected = isSameDay(day, selectedDate);
            const isToday = isSameDay(day, today);
            const dayNum = day.getDate();
            const dayLabel = DAY_LABELS[day.getDay()];

            return (
              <TouchableOpacity
                key={day.toISOString()}
                style={[
                  styles.calendarDay,
                  isSelected && styles.calendarDaySelected,
                ]}
                onPress={() => {
                  setSelectedDate(day);
                  setSelectedSlot(null);
                }}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.calendarDayLabel,
                    isSelected && styles.calendarDayLabelSelected,
                  ]}
                >
                  {dayLabel}
                </Text>
                <Text
                  style={[
                    styles.calendarDayNum,
                    isSelected && styles.calendarDayNumSelected,
                  ]}
                >
                  {dayNum}
                </Text>
                {isToday ? (
                  <View
                    style={[
                      styles.todayDot,
                      isSelected && styles.todayDotSelected,
                    ]}
                  />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Selected date label */}
        <Text style={styles.selectedDateLabel}>
          {formatSelectedDate(selectedDate)}
        </Text>

        {/* Note */}
        <View style={styles.noteBox}>
          <Ionicons
            name="information-circle-outline"
            size={16}
            color={theme.colors.primary}
          />
          <Text style={styles.noteText}>
            Take note: set at least 24 hours of availability you want to book.
          </Text>
        </View>

        {/* Time slots */}
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text style={styles.loadingText}>Loading available slots...</Text>
          </View>
        ) : availableSlots.length === 0 ? (
          <View style={styles.noSlotsContainer}>
            <Ionicons
              name="calendar-outline"
              size={40}
              color={theme.colors.textTertiary}
            />
            <Text style={styles.noSlotsText}>
              No available slots on this day
            </Text>
            <Text style={styles.noSlotsSubtext}>
              Try selecting a different date.
            </Text>
          </View>
        ) : (
          <View style={styles.slotsGrid}>
            {availableSlots.map((slot) => {
              const isSelected =
                selectedSlot?.start_time === slot.start_time &&
                selectedSlot?.end_time === slot.end_time;
              const slotKey = `${slot.start_time}-${slot.end_time}`;

              return (
                <TouchableOpacity
                  key={slotKey}
                  style={[
                    styles.slotChip,
                    isSelected && styles.slotChipSelected,
                  ]}
                  onPress={() => setSelectedSlot(slot)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.slotText,
                      isSelected && styles.slotTextSelected,
                    ]}
                  >
                    {formatTimeDisplay(slot.start_time)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <View style={styles.bottomActions}>
          <PrimaryButton
            label="Continue"
            onPress={handleContinue}
            disabled={!selectedSlot}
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
    paddingBottom: theme.spacing['4xl'],
  },
  tutorMini: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    marginHorizontal: theme.spacing['2xl'],
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    marginBottom: theme.spacing.lg,
    ...theme.shadows.card,
  },
  tutorMiniAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tutorMiniAvatarText: {
    ...theme.typography.h3,
    color: theme.colors.primary,
  },
  tutorMiniName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  tutorMiniSubject: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    paddingHorizontal: theme.spacing['2xl'],
    marginBottom: theme.spacing.lg,
  },
  calendarScroll: {
    marginBottom: theme.spacing.lg,
  },
  calendarStrip: {
    paddingHorizontal: theme.spacing['2xl'],
    gap: theme.spacing.sm,
  },
  calendarDay: {
    width: 52,
    height: 68,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    gap: theme.spacing.xs,
    ...theme.shadows.card,
  },
  calendarDaySelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  calendarDayLabel: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  calendarDayLabelSelected: {
    color: 'rgba(255,255,255,0.8)',
  },
  calendarDayNum: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '700',
  },
  calendarDayNumSelected: {
    color: theme.colors.surface,
  },
  todayDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: theme.colors.primary,
  },
  todayDotSelected: {
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  selectedDateLabel: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
    paddingHorizontal: theme.spacing['2xl'],
    marginBottom: theme.spacing.lg,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: theme.colors.sectionBg,
    marginHorizontal: theme.spacing['2xl'],
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.xl,
  },
  noteText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    flex: 1,
    lineHeight: 18,
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: theme.spacing['3xl'],
    gap: theme.spacing.md,
  },
  loadingText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  noSlotsContainer: {
    alignItems: 'center',
    paddingVertical: theme.spacing['3xl'],
    gap: theme.spacing.sm,
  },
  noSlotsText: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
  },
  noSlotsSubtext: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: theme.spacing['2xl'],
    gap: theme.spacing.md,
    marginBottom: theme.spacing['2xl'],
  },
  slotChip: {
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    minWidth: 100,
    alignItems: 'center',
    ...theme.shadows.card,
  },
  slotChipSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  slotText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
    fontWeight: '500',
  },
  slotTextSelected: {
    color: theme.colors.surface,
    fontWeight: '600',
  },
  bottomActions: {
    paddingHorizontal: theme.spacing['2xl'],
  },
});
