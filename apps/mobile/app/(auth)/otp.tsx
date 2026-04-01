import { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Keyboard,
  Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../src/theme';
import { BackButton, PrimaryButton } from '../../src/components';
import { useAuth } from '../../src/contexts/AuthContext';
import { authEndpoints } from '../../src/api/endpoints/auth';

const OTP_LENGTH = 6;
const RESEND_TIMER_SECONDS = 30;

type OtpState = 'idle' | 'filling' | 'success' | 'error' | 'expired';

export default function OtpScreen() {
  const router = useRouter();
  const { phone } = useLocalSearchParams<{
    phone: string;
    user_id: string;
  }>();
  const { verifyOtp } = useAuth();

  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [otpState, setOtpState] = useState<OtpState>('idle');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [timer, setTimer] = useState(RESEND_TIMER_SECONDS);
  const [canResend, setCanResend] = useState(false);

  const inputRefs = useRef<(TextInput | null)[]>(Array(OTP_LENGTH).fill(null));

  // Countdown timer
  useEffect(() => {
    if (timer <= 0) {
      setCanResend(true);
      setOtpState((prev) => (prev === 'idle' || prev === 'filling' ? 'expired' : prev));
      return;
    }
    const interval = setInterval(() => {
      setTimer((t) => t - 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [timer]);

  const handleDigitChange = (value: string, index: number) => {
    // Only accept single digit
    const digit = value.replace(/[^0-9]/g, '').slice(-1);

    const newDigits = [...digits];
    newDigits[index] = digit;
    setDigits(newDigits);

    if (otpState !== 'success') {
      setOtpState(newDigits.some((d) => d !== '') ? 'filling' : 'idle');
    }

    // Auto-advance to next input
    if (digit && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }

    // Auto-submit when all digits filled
    if (digit && newDigits.every((d) => d !== '')) {
      Keyboard.dismiss();
      void submitOtp(newDigits.join(''));
    }
  };

  const handleKeyPress = (key: string, index: number) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const submitOtp = useCallback(
    async (code: string) => {
      if (!phone) return;
      setIsSubmitting(true);
      try {
        await verifyOtp(phone, code);
        setOtpState('success');
        // Navigate after brief success display
        setTimeout(() => {
          router.replace('/(tabs)/home');
        }, 2000);
      } catch (err) {
        setOtpState('error');
        setDigits(Array(OTP_LENGTH).fill(''));
        inputRefs.current[0]?.focus();
        Alert.alert(
          'Verification Failed',
          err instanceof Error ? err.message : 'Invalid code. Please try again.'
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [phone, verifyOtp, router]
  );

  const handleResend = async () => {
    if (!phone || !canResend) return;
    try {
      await authEndpoints.sendOtp({ phone });
      setTimer(RESEND_TIMER_SECONDS);
      setCanResend(false);
      setOtpState('idle');
      setDigits(Array(OTP_LENGTH).fill(''));
      inputRefs.current[0]?.focus();
    } catch (err) {
      Alert.alert(
        'Failed to Resend',
        err instanceof Error ? err.message : 'Could not resend code.'
      );
    }
  };

  // Success screen: full blue overlay
  if (otpState === 'success') {
    return (
      <View style={styles.successScreen}>
        <View style={styles.successIconCircle}>
          <Ionicons
            name="checkmark"
            size={48}
            color={theme.colors.surface}
          />
        </View>
        <Text style={styles.successTitle}>Your account has been</Text>
        <Text style={styles.successTitle}>created successfully</Text>
        <Text style={styles.successSubtitle}>Welcome to StudyHall!</Text>
      </View>
    );
  }

  const maskedPhone = phone
    ? phone.replace(/(\d{3})\d{4}(\d{4})/, '$1 XXXX $2')
    : '';

  const getBorderColor = (index: number) => {
    if (otpState === 'error') return theme.colors.error;
    if (digits[index]) return theme.colors.success;
    return theme.colors.border;
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Header */}
        <BackButton style={styles.backButton} />

        <View style={styles.content}>
          <Text style={styles.title}>Verify your{'\n'}Phone Number</Text>
          <Text style={styles.subtitle}>
            Sent to the number: +1 {maskedPhone}
          </Text>

          {/* OTP Input Boxes */}
          <View style={styles.otpRow}>
            {digits.map((digit, index) => (
              <TextInput
                key={index}
                ref={(ref) => {
                  inputRefs.current[index] = ref;
                }}
                style={[
                  styles.otpBox,
                  { borderColor: getBorderColor(index) },
                  digit ? styles.otpBoxFilled : null,
                ]}
                value={digit}
                onChangeText={(value) => handleDigitChange(value, index)}
                onKeyPress={({ nativeEvent }) =>
                  handleKeyPress(nativeEvent.key, index)
                }
                keyboardType="number-pad"
                maxLength={1}
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                selectTextOnFocus
                editable={!isSubmitting}
              />
            ))}
          </View>

          {/* Timer / Resend */}
          <View style={styles.timerRow}>
            {canResend ? (
              <TouchableOpacity onPress={handleResend}>
                <Text style={styles.resendText}>Resend code</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.timerText}>
                You can resend the code in{' '}
                <Text style={styles.timerHighlight}>{timer} sec</Text>
              </Text>
            )}
          </View>

          {otpState === 'error' ? (
            <Text style={styles.errorText}>
              Invalid code. Please check and try again.
            </Text>
          ) : null}
        </View>

        {/* Submit Button */}
        <View style={styles.footer}>
          <PrimaryButton
            label="Verify"
            onPress={() => {
              const code = digits.join('');
              if (code.length === OTP_LENGTH) {
                void submitOtp(code);
              }
            }}
            loading={isSubmitting}
            disabled={digits.join('').length < OTP_LENGTH || isSubmitting}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.surface,
  },
  container: {
    flex: 1,
    paddingHorizontal: theme.spacing['2xl'],
  },
  backButton: {
    marginTop: theme.spacing.lg,
    marginBottom: theme.spacing['2xl'],
  },
  content: {
    flex: 1,
    alignItems: 'center',
  },
  title: {
    ...theme.typography.h1,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    marginBottom: theme.spacing.lg,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing['4xl'],
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: theme.spacing.md,
    marginBottom: theme.spacing['2xl'],
  },
  otpBox: {
    width: 48,
    height: 56,
    borderWidth: 1.5,
    borderRadius: theme.borderRadius.sm,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    backgroundColor: theme.colors.surface,
  },
  otpBoxFilled: {
    backgroundColor: theme.colors.sectionBg,
  },
  timerRow: {
    marginTop: theme.spacing.lg,
    alignItems: 'center',
  },
  timerText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  timerHighlight: {
    color: theme.colors.primary,
    fontWeight: '600',
  },
  resendText: {
    ...theme.typography.body,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  errorText: {
    ...theme.typography.bodySmall,
    color: theme.colors.error,
    marginTop: theme.spacing.lg,
    textAlign: 'center',
  },
  footer: {
    paddingBottom: theme.spacing['2xl'],
  },
  // Success screen
  successScreen: {
    flex: 1,
    backgroundColor: theme.colors.splashBlue,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing['2xl'],
  },
  successIconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing['3xl'],
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.5)',
  },
  successTitle: {
    ...theme.typography.h2,
    color: theme.colors.surface,
    textAlign: 'center',
  },
  successSubtitle: {
    ...theme.typography.body,
    color: 'rgba(255,255,255,0.8)',
    marginTop: theme.spacing.lg,
    textAlign: 'center',
  },
});
