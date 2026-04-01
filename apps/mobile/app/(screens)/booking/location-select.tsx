import {
  View,
  Text,
  FlatList,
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
import {
  locationEndpoints,
  type LocationWithDistance,
} from '../../../src/api/endpoints/locations';

function formatDistance(miles: number): string {
  if (miles < 0.1) return 'Nearby';
  return `${miles.toFixed(1)} miles`;
}

function LocationCard({
  location,
  selected,
  onSelect,
}: {
  location: LocationWithDistance;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.locationCard, selected && styles.locationCardSelected]}
      onPress={onSelect}
      activeOpacity={0.85}
    >
      {/* Photo placeholder */}
      <View style={styles.locationPhoto}>
        <Ionicons
          name="business-outline"
          size={32}
          color={
            selected ? theme.colors.primary : theme.colors.textTertiary
          }
        />
      </View>

      <View style={styles.locationInfo}>
        <View style={styles.locationNameRow}>
          <Text style={styles.locationName} numberOfLines={1}>
            {location.name}
          </Text>
          {location.is_available ? (
            <View style={styles.availableBadge}>
              <Text style={styles.availableText}>Available</Text>
            </View>
          ) : (
            <View style={styles.unavailableBadge}>
              <Text style={styles.unavailableText}>Unavailable</Text>
            </View>
          )}
        </View>

        <View style={styles.locationAddressRow}>
          <Ionicons name="location-outline" size={13} color={theme.colors.textTertiary} />
          <Text style={styles.locationAddress} numberOfLines={1}>
            {location.address}
          </Text>
        </View>

        <View style={styles.locationMeta}>
          <View style={styles.metaItem}>
            <Ionicons name="navigate-outline" size={13} color={theme.colors.textTertiary} />
            <Text style={styles.metaText}>
              {formatDistance(location.distance_miles)}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons name="people-outline" size={13} color={theme.colors.textTertiary} />
            <Text style={styles.metaText}>
              {location.seating_capacity} seats
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[
            styles.selectBtn,
            selected && styles.selectBtnSelected,
          ]}
          onPress={onSelect}
          activeOpacity={0.8}
        >
          {selected ? (
            <>
              <Ionicons name="checkmark" size={16} color={theme.colors.surface} />
              <Text style={[styles.selectBtnText, styles.selectBtnTextSelected]}>
                Selected
              </Text>
            </>
          ) : (
            <Text style={styles.selectBtnText}>Select</Text>
          )}
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
}

export default function LocationSelectScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    tutorId: string;
    tutorName: string;
    studentId: string;
    subject: string;
    rateCents: string;
    scheduledStart: string;
    scheduledEnd: string;
    selectedDate: string;
    selectedStartTime: string;
    selectedEndTime: string;
  }>();

  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['locations', params.selectedDate, params.selectedStartTime],
    queryFn: () =>
      locationEndpoints.getAvailable({
        date: params.selectedDate,
        start_time: params.selectedStartTime,
        end_time: params.selectedEndTime,
      }),
  });

  const locations: LocationWithDistance[] = data?.data ?? [];
  const selectedLocation = locations.find((l) => l.id === selectedLocationId);

  const handleContinue = () => {
    if (!selectedLocationId || !selectedLocation) return;
    router.push({
      pathname: '/(screens)/booking/booking-summary',
      params: {
        tutorId: params.tutorId,
        tutorName: params.tutorName,
        studentId: params.studentId,
        subject: params.subject,
        rateCents: params.rateCents,
        scheduledStart: params.scheduledStart,
        scheduledEnd: params.scheduledEnd,
        locationId: selectedLocationId,
        locationName: selectedLocation.name,
        locationAddress: selectedLocation.address,
      },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton />
        <View style={styles.stepPill}>
          <Text style={styles.stepText}>Step 4 of 5</Text>
        </View>
        <View style={styles.topBarRight} />
      </View>

      <View style={styles.contentHeader}>
        <Text style={styles.title}>Where will the session take place?</Text>
        <Text style={styles.subtitle}>
          Locations available for your selected time
        </Text>
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Finding locations...</Text>
        </View>
      ) : isError ? (
        <View style={styles.errorContainer}>
          <Ionicons name="alert-circle-outline" size={40} color={theme.colors.error} />
          <Text style={styles.errorText}>Failed to load locations.</Text>
        </View>
      ) : locations.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="location-outline" size={40} color={theme.colors.textTertiary} />
          <Text style={styles.emptyText}>No locations available</Text>
          <Text style={styles.emptySubtext}>
            No locations are available at this time. Try a different time slot.
          </Text>
        </View>
      ) : (
        <FlatList
          data={locations}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <LocationCard
              location={item}
              selected={selectedLocationId === item.id}
              onSelect={() => setSelectedLocationId(item.id)}
            />
          )}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}

      <View style={styles.bottomBar}>
        <PrimaryButton
          label="Continue"
          onPress={handleContinue}
          disabled={!selectedLocationId}
        />
      </View>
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
  contentHeader: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingBottom: theme.spacing.lg,
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.xs,
  },
  subtitle: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
  },
  loadingText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing['2xl'],
  },
  errorText: {
    ...theme.typography.body,
    color: theme.colors.error,
    textAlign: 'center',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing['2xl'],
  },
  emptyText: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
  },
  emptySubtext: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  listContent: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingBottom: theme.spacing['4xl'],
    gap: theme.spacing.md,
  },
  locationCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    ...theme.shadows.card,
    flexDirection: 'row',
  },
  locationCardSelected: {
    borderColor: theme.colors.primary,
  },
  locationPhoto: {
    width: 80,
    backgroundColor: theme.colors.divider,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 120,
  },
  locationInfo: {
    flex: 1,
    padding: theme.spacing.lg,
    gap: theme.spacing.xs,
  },
  locationNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  locationName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
    flex: 1,
  },
  availableBadge: {
    backgroundColor: '#DCFCE7',
    borderRadius: theme.borderRadius.pill,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
  },
  availableText: {
    ...theme.typography.caption,
    color: theme.colors.success,
    fontWeight: '600',
  },
  unavailableBadge: {
    backgroundColor: '#FEE2E2',
    borderRadius: theme.borderRadius.pill,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
  },
  unavailableText: {
    ...theme.typography.caption,
    color: theme.colors.error,
    fontWeight: '600',
  },
  locationAddressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationAddress: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    flex: 1,
  },
  locationMeta: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
  },
  selectBtn: {
    marginTop: theme.spacing.sm,
    height: 36,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: theme.spacing.xs,
  },
  selectBtnSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  selectBtnText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  selectBtnTextSelected: {
    color: theme.colors.surface,
  },
  bottomBar: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing['2xl'],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
});
