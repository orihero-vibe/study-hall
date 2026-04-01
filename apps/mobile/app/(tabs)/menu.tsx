import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Alert,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../src/theme';
import { useAuth } from '../../src/contexts/AuthContext';

type IoniconName = keyof typeof Ionicons.glyphMap;

interface MenuItem {
  label: string;
  icon: IoniconName;
  onPress: () => void;
  destructive?: boolean;
  badge?: string;
}

export default function MenuScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();

  const handleLogout = () => {
    Alert.alert('Log Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: () => void logout(),
      },
    ]);
  };

  const parentMenuItems: MenuItem[] = [
    {
      label: 'Profile',
      icon: 'person-outline',
      onPress: () => router.push('/(screens)/edit-profile'),
    },
    {
      label: 'Bookings',
      icon: 'calendar-outline',
      onPress: () => router.push('/(tabs)/sessions'),
    },
    {
      label: 'Messages',
      icon: 'chatbubbles-outline',
      onPress: () => router.push('/(screens)/conversation-list'),
    },
    {
      label: 'Payment Methods',
      icon: 'card-outline',
      onPress: () => {},
    },
    {
      label: 'Become a Tutor',
      icon: 'school-outline',
      onPress: () => {},
    },
    {
      label: 'Help Center',
      icon: 'help-circle-outline',
      onPress: () => {},
    },
  ];

  const tutorMenuItems: MenuItem[] = [
    {
      label: 'Profile',
      icon: 'person-outline',
      onPress: () => router.push('/(screens)/edit-profile'),
    },
    {
      label: 'Messages',
      icon: 'chatbubbles-outline',
      onPress: () => router.push('/(screens)/conversation-list'),
    },
    {
      label: 'Availability',
      icon: 'time-outline',
      onPress: () => {},
    },
    {
      label: 'Earnings',
      icon: 'cash-outline',
      onPress: () => router.push('/(tabs)/earnings'),
    },
    {
      label: 'Payment Setup',
      icon: 'card-outline',
      onPress: () => {},
    },
    {
      label: 'Help Center',
      icon: 'help-circle-outline',
      onPress: () => {},
    },
  ];

  const menuItems =
    user?.role === 'tutor' ? tutorMenuItems : parentMenuItems;

  const firstName = user?.full_name?.split(' ')[0] ?? 'User';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <Text style={styles.header}>Menu</Text>

        {/* User info header card */}
        <View style={styles.userHeader}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitial}>
              {user?.full_name?.charAt(0).toUpperCase() ?? '?'}
            </Text>
          </View>
          <View style={styles.userInfo}>
            <Text style={styles.userName}>{user?.full_name ?? 'User'}</Text>
            <Text style={styles.userEmail}>{user?.email ?? ''}</Text>
          </View>
          <View style={styles.roleBadge}>
            <Text style={styles.roleText}>
              {user?.role === 'tutor' ? 'Tutor' : 'Parent'}
            </Text>
          </View>
        </View>

        {/* Menu items */}
        <View style={styles.menuList}>
          {menuItems.map((item, index) => (
            <TouchableOpacity
              key={item.label}
              style={[
                styles.menuItem,
                index === menuItems.length - 1 && styles.menuItemLast,
              ]}
              onPress={item.onPress}
              activeOpacity={0.7}
            >
              <View style={styles.menuItemLeft}>
                <View style={styles.menuIconContainer}>
                  <Ionicons
                    name={item.icon}
                    size={20}
                    color={theme.colors.primary}
                  />
                </View>
                <Text style={styles.menuItemLabel}>{item.label}</Text>
              </View>
              <View style={styles.menuItemRight}>
                {item.badge ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{item.badge}</Text>
                  </View>
                ) : null}
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={theme.colors.textTertiary}
                />
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* Log out button */}
        <TouchableOpacity
          style={styles.logoutBtn}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <Ionicons name="log-out-outline" size={20} color={theme.colors.error} />
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>

        <Text style={styles.version}>StudyHall v1.0.0</Text>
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
  scrollContent: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing['2xl'],
    paddingBottom: theme.spacing['4xl'],
  },
  header: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing['2xl'],
  },
  userHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    marginBottom: theme.spacing['2xl'],
    gap: theme.spacing.md,
    ...theme.shadows.card,
  },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    ...theme.typography.h2,
    color: theme.colors.primary,
  },
  userInfo: {
    flex: 1,
    gap: 2,
  },
  userName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  userEmail: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  roleBadge: {
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.pill,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  roleText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  menuList: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    overflow: 'hidden',
    marginBottom: theme.spacing['2xl'],
    ...theme.shadows.card,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.divider,
  },
  menuItemLast: {
    borderBottomWidth: 0,
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.lg,
  },
  menuIconContainer: {
    width: 36,
    height: 36,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.sectionBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemLabel: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
  },
  menuItemRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  badge: {
    backgroundColor: theme.colors.error,
    borderRadius: theme.borderRadius.pill,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xs,
  },
  badgeText: {
    ...theme.typography.caption,
    color: theme.colors.surface,
    fontWeight: '700',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEE2E2',
    borderRadius: theme.borderRadius.lg,
    height: 56,
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.xl,
  },
  logoutText: {
    ...theme.typography.button,
    color: theme.colors.error,
  },
  version: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    textAlign: 'center',
  },
});
