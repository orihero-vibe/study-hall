import { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  TextInput,
  FlatList,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { theme } from '../../src/theme';
import { SubjectChip } from '../../src/components';
import { tutorEndpoints, type TutorListItem } from '../../src/api/endpoints/tutors';

const SUBJECT_FILTERS = [
  'All',
  'Math',
  'Science',
  'English',
  'SAT Prep',
  'Writing',
  'Spanish',
  'History',
  'Biology',
  'Chemistry',
];

type SortOption = 'rate_asc' | 'rate_desc' | 'rating_desc';

const SORT_OPTIONS: Array<{ value: SortOption; label: string }> = [
  { value: 'rate_asc', label: 'Price: Low to High' },
  { value: 'rate_desc', label: 'Price: High to Low' },
  { value: 'rating_desc', label: 'Highest Rated' },
];

function StarRating({ rating }: { rating: number }) {
  return (
    <View style={starStyles.row}>
      <Ionicons name="star" size={13} color="#F59E0B" />
      <Text style={starStyles.text}>{rating.toFixed(1)}</Text>
    </View>
  );
}

const starStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  text: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
});

function TutorCard({
  tutor,
  onBook,
  onViewProfile,
}: {
  tutor: TutorListItem;
  onBook: () => void;
  onViewProfile: () => void;
}) {
  const initial = tutor.full_name.charAt(0).toUpperCase();
  const subjects: string[] = tutor.subjects ?? [];
  const visibleSubjects = subjects.slice(0, 3);
  const extraCount = subjects.length - 3;

  return (
    <TouchableOpacity style={tutorCardStyles.card} onPress={onViewProfile} activeOpacity={0.9}>
      <View style={tutorCardStyles.header}>
        <View style={tutorCardStyles.avatarWrapper}>
          <View style={tutorCardStyles.avatar}>
            <Text style={tutorCardStyles.avatarText}>{initial}</Text>
          </View>
        </View>

        <View style={tutorCardStyles.info}>
          <Text style={tutorCardStyles.name}>{tutor.full_name}</Text>
          <View style={tutorCardStyles.ratingRow}>
            <StarRating rating={tutor.rating} />
            <Text style={tutorCardStyles.reviewCount}>
              ({tutor.review_count} reviews)
            </Text>
          </View>
          <Text style={tutorCardStyles.availability}>
            {tutor.is_available_now ? (
              <Text style={tutorCardStyles.available}>Available now</Text>
            ) : (
              <Text style={tutorCardStyles.unavailable}>Unavailable</Text>
            )}
          </Text>
        </View>

        <Text style={tutorCardStyles.rate}>
          ${Math.round(tutor.hourly_rate_cents / 100)}{' '}
          <Text style={tutorCardStyles.rateUnit}>/hr</Text>
        </Text>
      </View>

      {/* Subject chips */}
      <View style={tutorCardStyles.subjectsRow}>
        {visibleSubjects.map((sub) => (
          <View key={sub} style={tutorCardStyles.subjectPill}>
            <Text style={tutorCardStyles.subjectPillText}>{sub}</Text>
          </View>
        ))}
        {extraCount > 0 ? (
          <View style={[tutorCardStyles.subjectPill, tutorCardStyles.subjectPillExtra]}>
            <Text style={tutorCardStyles.subjectPillText}>+{extraCount}</Text>
          </View>
        ) : null}
      </View>

      {/* Book button */}
      <TouchableOpacity style={tutorCardStyles.bookBtn} onPress={onBook} activeOpacity={0.85}>
        <Text style={tutorCardStyles.bookBtnText}>Book Session</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const tutorCardStyles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    ...theme.shadows.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: theme.spacing.md,
    gap: theme.spacing.md,
  },
  avatarWrapper: {},
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    ...theme.typography.h2,
    color: theme.colors.primary,
  },
  info: {
    flex: 1,
    gap: theme.spacing.xs,
  },
  name: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  reviewCount: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
  },
  availability: {},
  available: {
    ...theme.typography.caption,
    color: theme.colors.success,
    fontWeight: '500',
  },
  unavailable: {
    ...theme.typography.caption,
    color: theme.colors.error,
    fontWeight: '500',
  },
  rate: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
  },
  rateUnit: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    fontWeight: '400',
  },
  subjectsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  subjectPill: {
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.pill,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  subjectPillExtra: {
    backgroundColor: theme.colors.divider,
  },
  subjectPillText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '500',
  },
  bookBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookBtnText: {
    ...theme.typography.button,
    color: theme.colors.surface,
  },
});

function FilterSheet({
  visible,
  onClose,
  selectedSort,
  onSortChange,
  selectedSubject,
  onSubjectChange,
}: {
  visible: boolean;
  onClose: () => void;
  selectedSort: SortOption;
  onSortChange: (s: SortOption) => void;
  selectedSubject: string;
  onSubjectChange: (s: string) => void;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <TouchableOpacity style={filterStyles.overlay} onPress={onClose} activeOpacity={1} />
      <View style={filterStyles.sheet}>
        <View style={filterStyles.handle} />
        <Text style={filterStyles.sheetTitle}>Filters</Text>

        <Text style={filterStyles.sectionLabel}>Subject</Text>
        <View style={filterStyles.chipsWrap}>
          {SUBJECT_FILTERS.map((sub) => (
            <SubjectChip
              key={sub}
              label={sub}
              selected={selectedSubject === sub}
              onPress={() => onSubjectChange(sub)}
            />
          ))}
        </View>

        <Text style={filterStyles.sectionLabel}>Sort By</Text>
        {SORT_OPTIONS.map((opt) => (
          <TouchableOpacity
            key={opt.value}
            style={filterStyles.sortOption}
            onPress={() => onSortChange(opt.value)}
          >
            <Text style={filterStyles.sortLabel}>{opt.label}</Text>
            <View
              style={[
                filterStyles.radio,
                selectedSort === opt.value && filterStyles.radioSelected,
              ]}
            >
              {selectedSort === opt.value ? (
                <View style={filterStyles.radioDot} />
              ) : null}
            </View>
          </TouchableOpacity>
        ))}

        <TouchableOpacity style={filterStyles.applyBtn} onPress={onClose}>
          <Text style={filterStyles.applyBtnText}>Apply Filters</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const filterStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
    padding: theme.spacing['2xl'],
    paddingBottom: theme.spacing['4xl'],
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
    alignSelf: 'center',
    marginBottom: theme.spacing.xl,
  },
  sheetTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing['2xl'],
  },
  sectionLabel: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: theme.spacing.md,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: theme.spacing['2xl'],
  },
  sortOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  sortLabel: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    borderColor: theme.colors.primary,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.colors.primary,
  },
  applyBtn: {
    marginTop: theme.spacing['2xl'],
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: {
    ...theme.typography.button,
    color: theme.colors.surface,
  },
});

export default function FindTutorScreen() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('All');
  const [sortBy, setSortBy] = useState<SortOption>('rating_desc');
  const [filterVisible, setFilterVisible] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['tutors', selectedSubject, sortBy, searchQuery],
    queryFn: () =>
      tutorEndpoints.search({
        subject: selectedSubject !== 'All' ? selectedSubject : undefined,
        query: searchQuery.trim() || undefined,
        sort: sortBy,
        limit: 20,
      }),
    placeholderData: (prev) => prev,
  });

  const tutors = data?.data?.tutors ?? [];
  const total = data?.data?.total ?? 0;

  const handleBookSession = (tutor: TutorListItem) => {
    router.push({
      pathname: '/(screens)/booking/student-select',
      params: { tutorId: tutor.id, tutorName: tutor.full_name },
    });
  };

  const handleViewProfile = (tutor: TutorListItem) => {
    router.push({
      pathname: '/(screens)/tutor-profile',
      params: { tutorId: tutor.id },
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Find a Tutor</Text>
      </View>

      {/* Search bar */}
      <View style={styles.searchRow}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color={theme.colors.textTertiary} />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search by name or subject..."
            placeholderTextColor={theme.colors.textTertiary}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {searchQuery.length > 0 ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={theme.colors.textTertiary} />
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity
          style={styles.filterBtn}
          onPress={() => setFilterVisible(true)}
          activeOpacity={0.8}
        >
          <Ionicons name="options-outline" size={20} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      {/* Subject chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
        style={styles.chipsScroll}
      >
        {SUBJECT_FILTERS.map((subj) => (
          <SubjectChip
            key={subj}
            label={subj}
            selected={selectedSubject === subj}
            onPress={() => setSelectedSubject(subj)}
            style={styles.chip}
          />
        ))}
      </ScrollView>

      {/* Count row */}
      <View style={styles.countRow}>
        <Text style={styles.countText}>
          {isLoading ? 'Loading...' : `${total} approved tutor${total !== 1 ? 's' : ''}`}
        </Text>
      </View>

      {/* Tutor list */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Finding tutors...</Text>
        </View>
      ) : isError ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="alert-circle-outline" size={48} color={theme.colors.error} />
          <Text style={styles.emptyTitle}>Something went wrong</Text>
          <Text style={styles.emptySubtitle}>Please try again later.</Text>
        </View>
      ) : tutors.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyEmoji}>😔</Text>
          <Text style={styles.emptyTitle}>No tutors found</Text>
          <Text style={styles.emptySubtitle}>
            No tutors found for this subject. Try a different filter.
          </Text>
        </View>
      ) : (
        <FlatList
          data={tutors}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <TutorCard
              tutor={item}
              onBook={() => handleBookSession(item)}
              onViewProfile={() => handleViewProfile(item)}
            />
          )}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}

      <FilterSheet
        visible={filterVisible}
        onClose={() => setFilterVisible(false)}
        selectedSort={sortBy}
        onSortChange={setSortBy}
        selectedSubject={selectedSubject}
        onSubjectChange={setSelectedSubject}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing['2xl'],
    paddingBottom: theme.spacing.md,
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing['2xl'],
    marginBottom: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.lg,
    height: 48,
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: {
    flex: 1,
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    padding: 0,
  },
  filterBtn: {
    width: 48,
    height: 48,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipsScroll: {
    marginBottom: theme.spacing.lg,
  },
  chipsRow: {
    paddingHorizontal: theme.spacing['2xl'],
    gap: theme.spacing.sm,
  },
  chip: {
    marginRight: 0,
    marginBottom: 0,
  },
  countRow: {
    paddingHorizontal: theme.spacing['2xl'],
    marginBottom: theme.spacing.md,
  },
  countText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
    fontWeight: '500',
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
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing['3xl'],
    gap: theme.spacing.md,
  },
  emptyEmoji: {
    fontSize: 48,
  },
  emptyTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  emptySubtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  listContent: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingBottom: theme.spacing['4xl'],
  },
});
