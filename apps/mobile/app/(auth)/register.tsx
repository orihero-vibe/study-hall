import { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../src/theme';
import { TextInput, PrimaryButton } from '../../src/components';
import { useAuth } from '../../src/contexts/AuthContext';

const registerSchema = z.object({
  full_name: z.string().min(2, 'Full name must be at least 2 characters'),
  email: z.string().email('Please enter a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  phone: z
    .string()
    .min(10, 'Please enter a valid phone number')
    .regex(/^[0-9]+$/, 'Phone number must contain only digits'),
  role: z.enum(['parent', 'tutor'] as const),
  agreeToPrivacy: z.literal(true, {
    errorMap: () => ({ message: 'You must agree to the Privacy Policy' }),
  }),
});

type RegisterFormData = z.infer<typeof registerSchema>;

export default function RegisterScreen() {
  const router = useRouter();
  const { register } = useAuth();
  const [showPassword, setShowPassword] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
    watch,
    setValue,
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      full_name: '',
      email: '',
      password: '',
      phone: '',
      role: 'parent',
      agreeToPrivacy: undefined,
    },
  });

  const selectedRole = watch('role');
  const agreeToPrivacy = watch('agreeToPrivacy');

  const onSubmit = async (data: RegisterFormData) => {
    try {
      const { agreeToPrivacy: _agree, ...registerData } = data;
      void _agree;
      const result = await register(registerData);
      router.push({
        pathname: '/(auth)/otp',
        params: {
          phone: data.phone,
          user_id: result.user_id,
        },
      });
    } catch (err) {
      Alert.alert(
        'Registration Failed',
        err instanceof Error ? err.message : 'Something went wrong. Please try again.'
      );
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Logo */}
          <View style={styles.logoContainer}>
            <View style={styles.logoCircle}>
              <Ionicons name="school" size={40} color={theme.colors.surface} />
            </View>
            <Text style={styles.logoText}>StudyHall</Text>
          </View>

          {/* Headline */}
          <Text style={styles.headline}>Get Started now</Text>
          <Text style={styles.subheadline}>
            Create an account or log in to explore about our app
          </Text>

          {/* Tab Toggle */}
          <View style={styles.tabRow}>
            <TouchableOpacity
              style={[styles.tab, styles.tabInactive]}
              onPress={() => router.replace('/(auth)/login')}
            >
              <Text style={[styles.tabLabel, styles.tabLabelInactive]}>
                Log In
              </Text>
            </TouchableOpacity>
            <View style={[styles.tab, styles.tabActive]}>
              <Text style={[styles.tabLabel, styles.tabLabelActive]}>
                Sign Up
              </Text>
            </View>
          </View>

          {/* Role Selector */}
          <View style={styles.roleRow}>
            <TouchableOpacity
              style={[
                styles.roleButton,
                selectedRole === 'parent' && styles.roleButtonActive,
              ]}
              onPress={() => setValue('role', 'parent')}
              activeOpacity={0.7}
            >
              <Ionicons
                name="person-outline"
                size={18}
                color={
                  selectedRole === 'parent'
                    ? theme.colors.surface
                    : theme.colors.textSecondary
                }
              />
              <Text
                style={[
                  styles.roleLabel,
                  selectedRole === 'parent' && styles.roleLabelActive,
                ]}
              >
                Parent
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.roleButton,
                selectedRole === 'tutor' && styles.roleButtonActive,
              ]}
              onPress={() => setValue('role', 'tutor')}
              activeOpacity={0.7}
            >
              <Ionicons
                name="school-outline"
                size={18}
                color={
                  selectedRole === 'tutor'
                    ? theme.colors.surface
                    : theme.colors.textSecondary
                }
              />
              <Text
                style={[
                  styles.roleLabel,
                  selectedRole === 'tutor' && styles.roleLabelActive,
                ]}
              >
                Tutor
              </Text>
            </TouchableOpacity>
          </View>

          {/* Form */}
          <View style={styles.form}>
            <Controller
              control={control}
              name="full_name"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  label="Full Name"
                  placeholder="Enter your full name"
                  autoCapitalize="words"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.full_name?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  label="Email"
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

            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  label="Password"
                  placeholder="Create a password"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.password?.message}
                  rightIcon={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  onRightIconPress={() => setShowPassword(!showPassword)}
                />
              )}
            />

            {/* Phone Number with country code */}
            <View style={styles.phoneContainer}>
              <View style={styles.countryCode}>
                <Text style={styles.countryCodeText}>+1</Text>
              </View>
              <View style={styles.phoneInputWrapper}>
                <Controller
                  control={control}
                  name="phone"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <TextInput
                      label="Phone Number"
                      placeholder="Enter your phone number"
                      keyboardType="phone-pad"
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      error={errors.phone?.message}
                      containerStyle={styles.phoneInput}
                    />
                  )}
                />
              </View>
            </View>

            {/* Privacy Policy Checkbox */}
            <TouchableOpacity
              style={styles.privacyRow}
              onPress={() => {
                if (agreeToPrivacy) {
                  // @ts-expect-error — intentionally clearing required literal field
                  setValue('agreeToPrivacy', undefined);
                } else {
                  setValue('agreeToPrivacy', true);
                }
              }}
              activeOpacity={0.7}
            >
              <View
                style={[
                  styles.checkbox,
                  agreeToPrivacy && styles.checkboxChecked,
                ]}
              >
                {agreeToPrivacy ? (
                  <Ionicons
                    name="checkmark"
                    size={12}
                    color={theme.colors.surface}
                  />
                ) : null}
              </View>
              <Text style={styles.privacyText}>
                Agree to{' '}
                <Text style={styles.privacyLink}>Privacy Policy</Text>
              </Text>
            </TouchableOpacity>
            {errors.agreeToPrivacy ? (
              <Text style={styles.errorText}>
                {errors.agreeToPrivacy.message}
              </Text>
            ) : null}

            <PrimaryButton
              label="Continue"
              onPress={handleSubmit(onSubmit)}
              loading={isSubmitting}
              disabled={isSubmitting}
              style={styles.submitButton}
            />
          </View>
        </ScrollView>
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
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: theme.spacing['2xl'],
    paddingBottom: theme.spacing['2xl'],
  },
  logoContainer: {
    alignItems: 'center',
    marginTop: theme.spacing['3xl'],
    marginBottom: theme.spacing['2xl'],
  },
  logoCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.md,
    ...theme.shadows.card,
  },
  logoText: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
  },
  headline: {
    ...theme.typography.h1,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginBottom: theme.spacing.sm,
  },
  subheadline: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing['3xl'],
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: theme.colors.divider,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.xs,
    marginBottom: theme.spacing.xl,
  },
  tab: {
    flex: 1,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    borderRadius: theme.borderRadius.sm,
  },
  tabActive: {
    backgroundColor: theme.colors.surface,
    ...theme.shadows.card,
  },
  tabInactive: {
    backgroundColor: 'transparent',
  },
  tabLabel: {
    ...theme.typography.button,
  },
  tabLabelActive: {
    color: theme.colors.primary,
  },
  tabLabelInactive: {
    color: theme.colors.textSecondary,
  },
  roleRow: {
    flexDirection: 'row',
    marginBottom: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  roleButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    gap: theme.spacing.sm,
  },
  roleButtonActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  roleLabel: {
    ...theme.typography.button,
    color: theme.colors.textSecondary,
  },
  roleLabelActive: {
    color: theme.colors.surface,
  },
  form: {
    flex: 1,
  },
  phoneContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.sm,
  },
  countryCode: {
    height: 48,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.divider,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.xl + theme.spacing.xs,
  },
  countryCodeText: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '500',
  },
  phoneInputWrapper: {
    flex: 1,
  },
  phoneInput: {
    marginBottom: theme.spacing.lg,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: theme.spacing.sm,
  },
  checkboxChecked: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  privacyText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  privacyLink: {
    color: theme.colors.primary,
    fontWeight: '500',
  },
  errorText: {
    ...theme.typography.caption,
    color: theme.colors.error,
    marginBottom: theme.spacing.md,
    marginTop: -theme.spacing.sm,
  },
  submitButton: {
    marginTop: theme.spacing.lg,
  },
});
