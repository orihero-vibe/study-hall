import { ActivityIndicator, View, StyleSheet, ViewStyle } from 'react-native';
import { theme } from '../theme';

interface LoadingSpinnerProps {
  size?: 'small' | 'large';
  color?: string;
  style?: ViewStyle;
  fullScreen?: boolean;
}

export function LoadingSpinner({
  size = 'large',
  color,
  style,
  fullScreen = false,
}: LoadingSpinnerProps) {
  if (fullScreen) {
    return (
      <View style={[styles.fullScreen, style]}>
        <ActivityIndicator
          size={size}
          color={color ?? theme.colors.primary}
        />
      </View>
    );
  }

  return (
    <ActivityIndicator
      size={size}
      color={color ?? theme.colors.primary}
      style={style}
    />
  );
}

const styles = StyleSheet.create({
  fullScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
  },
});
