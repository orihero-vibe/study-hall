import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { theme } from '../../src/theme';
import { TextInput, PrimaryButton, BackButton } from '../../src/components';
import { useAuth } from '../../src/contexts/AuthContext';

const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { forgotPassword } = useAuth();
  const [submitted, setSubmitted] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
    getValues,
  } = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (data: ForgotPasswordFormData) => {
    try {
      await forgotPassword(data.email);
      setSubmitted(true);
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Something went wrong. Please try again.'
      );
    }
  };

  if (submitted) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <BackButton style={styles.backButton} />
          <View style={styles.successContent}>
            <View style={styles.successIconCircle}>
              <Text style={styles.successIcon}>✉️</Text>
            </View>
            <Text style={styles.title}>Check Your Email</Text>
            <Text style={styles.successSubtitle}>
              We sent a password reset link to{'\n'}
              <Text style={styles.emailHighlight}>{getValues('email')}</Text>
            </Text>
            <PrimaryButton
              label="Back to Login"
              onPress={() => router.replace('/(auth)/login')}
              style={styles.backToLoginButton}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.container}>
          <BackButton style={styles.backButton} />

          <View style={styles.content}>
            <Text style={styles.title}>Forgot the password</Text>
            <Text style={styles.subtitle}>
              Please enter your email address to receive a verification code
            </Text>

            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  label="Email Address"
                  placeholder="Enter your email"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.email?.message}
                />
              )}
            />
          </View>

          <View style={styles.footer}>
            <PrimaryButton
              label="Submit"
              onPress={handleSubmit(onSubmit)}
              loading={isSubmitting}
              disabled={isSubmitting}
              style={styles.submitButton}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.surface,
  },
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: theme.spacing['2xl'],
  },
  backButton: {
    marginTop: theme.spacing.lg,
    marginBottom: theme.spacing['3xl'],
  },
  content: {
    flex: 1,
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    marginBottom: theme.spacing.lg,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing['3xl'],
    lineHeight: 24,
  },
  footer: {
    paddingBottom: theme.spacing['2xl'],
  },
  submitButton: {
    backgroundColor: theme.colors.success,
  },
  // Success state
  successContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: theme.spacing['4xl'],
  },
  successIconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.divider,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing['2xl'],
  },
  successIcon: {
    fontSize: 40,
  },
  successSubtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: theme.spacing.lg,
    marginBottom: theme.spacing['3xl'],
    lineHeight: 24,
  },
  emailHighlight: {
    color: theme.colors.primary,
    fontWeight: '500',
  },
  backToLoginButton: {
    width: '100%',
  },
});
