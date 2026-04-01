import { Tabs, Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../src/theme';
import { useAuth } from '../../src/contexts/AuthContext';
import { LoadingSpinner } from '../../src/components';

type IoniconName = keyof typeof Ionicons.glyphMap;

interface TabConfig {
  name: string;
  title: string;
  icon: IoniconName;
  activeIcon: IoniconName;
}

const PARENT_TABS: TabConfig[] = [
  {
    name: 'home',
    title: 'Home',
    icon: 'home-outline',
    activeIcon: 'home',
  },
  {
    name: 'find-tutor',
    title: 'Find Tutor',
    icon: 'search-outline',
    activeIcon: 'search',
  },
  {
    name: 'sessions',
    title: 'Sessions',
    icon: 'calendar-outline',
    activeIcon: 'calendar',
  },
  {
    name: 'menu',
    title: 'Menu',
    icon: 'menu-outline',
    activeIcon: 'menu',
  },
];

const TUTOR_TABS: TabConfig[] = [
  {
    name: 'home',
    title: 'Home',
    icon: 'home-outline',
    activeIcon: 'home',
  },
  {
    name: 'sessions',
    title: 'Sessions',
    icon: 'calendar-outline',
    activeIcon: 'calendar',
  },
  {
    name: 'earnings',
    title: 'Earnings',
    icon: 'cash-outline',
    activeIcon: 'cash',
  },
  {
    name: 'menu',
    title: 'Menu',
    icon: 'menu-outline',
    activeIcon: 'menu',
  },
];

export default function TabsLayout() {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return <LoadingSpinner fullScreen />;
  }

  if (!isAuthenticated) {
    return <Redirect href="/(auth)/welcome" />;
  }

  const tabs = user?.role === 'tutor' ? TUTOR_TABS : PARENT_TABS;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.tabActive,
        tabBarInactiveTintColor: theme.colors.tabInactive,
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border,
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
          paddingTop: 8,
        },
        tabBarLabelStyle: {
          ...theme.typography.tabLabel,
        },
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons
                name={focused ? tab.activeIcon : tab.icon}
                size={size}
                color={color}
              />
            ),
          }}
        />
      ))}
      {/* Hide screens that aren't in current role's tabs */}
      {user?.role === 'tutor' ? (
        <Tabs.Screen name="find-tutor" options={{ href: null }} />
      ) : (
        <Tabs.Screen name="earnings" options={{ href: null }} />
      )}
    </Tabs>
  );
}
