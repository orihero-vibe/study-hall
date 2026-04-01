import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  TouchableOpacity,
  TextInput,
  Animated,
  Easing,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, useEffect, useRef, useCallback } from 'react';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { theme } from '../../src/theme';
import { BackButton, PrimaryButton } from '../../src/components';
import { sessionEndpoints } from '../../src/api/endpoints/sessions';
import { qrEndpoints, type QrScanResult } from '../../src/api/endpoints/qr';

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

type ScannerState = 'scanning' | 'manual' | 'success' | 'checkout_confirm' | 'error';

interface ScanResultViewProps {
  result: QrScanResult;
  onDone: () => void;
}

function CheckInSuccessView({ result, onDone }: ScanResultViewProps) {
  return (
    <View style={styles.resultContainer}>
      <View style={styles.successIconContainer}>
        <Ionicons name="checkmark-circle" size={80} color={theme.colors.success} />
      </View>
      <Text style={styles.successTitle}>Checked In!</Text>
      <Text style={styles.successStudentName}>{result.student_name}</Text>
      <Text style={styles.successSubtitle}>Session is now in progress</Text>

      <View style={styles.resultInfoCard}>
        <View style={styles.resultInfoRow}>
          <Ionicons name="book-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.resultInfoText}>{result.subject}</Text>
        </View>
        <View style={styles.resultInfoRow}>
          <Ionicons name="time-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.resultInfoText}>
            {formatTime(result.scheduled_start)} - {formatTime(result.scheduled_end)}
          </Text>
        </View>
        <View style={styles.resultInfoRow}>
          <Ionicons name="location-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.resultInfoText}>{result.location_name}</Text>
        </View>
      </View>

      <PrimaryButton label="View Session Details" onPress={onDone} />
    </View>
  );
}

interface CheckoutConfirmViewProps {
  result: QrScanResult;
  onConfirm: () => void;
  onCancel: () => void;
  isConfirming: boolean;
}

function CheckoutConfirmView({ result, onConfirm, onCancel, isConfirming }: CheckoutConfirmViewProps) {
  return (
    <View style={styles.resultContainer}>
      <Text style={styles.checkoutTitle}>Session Summary</Text>

      <View style={styles.resultInfoCard}>
        <View style={styles.resultInfoRow}>
          <Ionicons name="person-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.resultInfoText}>{result.student_name}</Text>
        </View>
        <View style={styles.resultInfoRow}>
          <Ionicons name="book-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.resultInfoText}>{result.subject}</Text>
        </View>
        <View style={styles.resultInfoRow}>
          <Ionicons name="time-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.resultInfoText}>{result.duration_minutes} minutes</Text>
        </View>
      </View>

      <View style={styles.checkoutConfirmBox}>
        <Text style={styles.checkoutConfirmLabel}>By checking out you confirm:</Text>
        <Text style={styles.checkoutConfirmItem}>• Session completed</Text>
        <Text style={styles.checkoutConfirmItem}>
          • {formatCents(result.total_cents)} will be charged
        </Text>
      </View>

      <View style={styles.checkoutActions}>
        <TouchableOpacity
          style={styles.checkoutConfirmButton}
          onPress={onConfirm}
          disabled={isConfirming}
          activeOpacity={0.8}
        >
          {isConfirming ? (
            <ActivityIndicator size="small" color={theme.colors.surface} />
          ) : (
            <Text style={styles.checkoutConfirmButtonText}>Confirm &amp; Checkout</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity style={styles.checkoutCancelLink} onPress={onCancel}>
          <Text style={styles.checkoutCancelText}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function QrScannerScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [scannerState, setScannerState] = useState<ScannerState>('scanning');
  const [manualCode, setManualCode] = useState('');
  const [scanResult, setScanResult] = useState<QrScanResult | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [scanned, setScanned] = useState(false);
  const scanLineAnim = useRef(new Animated.Value(0)).current;

  const { data: sessionData } = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => sessionEndpoints.getById(sessionId),
    enabled: !!sessionId,
  });

  const session = sessionData?.data;

  const scanMutation = useMutation({
    mutationFn: (payload: string) => qrEndpoints.scan(sessionId, payload),
    onSuccess: (res) => {
      const result = res.data;
      setScanResult(result);
      if (result.action === 'checked_in') {
        setScannerState('success');
      } else {
        setScannerState('checkout_confirm');
      }
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof Error ? err.message : 'Invalid QR code. Please try again.'
      );
      setScannerState('error');
      // Reset after 3 seconds
      setTimeout(() => {
        setScannerState('scanning');
        setScanned(false);
        setErrorMessage('');
      }, 3000);
    },
  });

  // Animate scan line
  useEffect(() => {
    if (scannerState !== 'scanning') return;

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.timing(scanLineAnim, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [scannerState, scanLineAnim]);

  const handleBarCodeScanned = useCallback(
    ({ data }: { data: string }) => {
      if (scanned || scanMutation.isPending) return;
      setScanned(true);
      scanMutation.mutate(data);
    },
    [scanned, scanMutation]
  );

  const handleManualSubmit = useCallback(() => {
    if (!manualCode.trim()) return;
    scanMutation.mutate(manualCode.trim());
  }, [manualCode, scanMutation]);

  const handleDone = useCallback(() => {
    router.replace({
      pathname: '/(screens)/session-detail',
      params: { sessionId },
    });
  }, [router, sessionId]);

  // Permission not yet determined
  if (!permission) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  // Result screens
  if (scannerState === 'success' && scanResult) {
    return (
      <SafeAreaView style={[styles.safeArea, styles.resultSafeArea]}>
        <CheckInSuccessView result={scanResult} onDone={handleDone} />
      </SafeAreaView>
    );
  }

  if (scannerState === 'checkout_confirm' && scanResult) {
    return (
      <SafeAreaView style={[styles.safeArea, styles.resultSafeArea]}>
        <CheckoutConfirmView
          result={scanResult}
          onConfirm={() => {
            // The scan mutation already confirmed the checkout via API
            handleDone();
          }}
          onCancel={() => {
            setScannerState('scanning');
            setScanned(false);
          }}
          isConfirming={false}
        />
      </SafeAreaView>
    );
  }

  const scanLineTranslate = scanLineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 200],
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <BackButton color={theme.colors.surface} />
        <Text style={styles.topBarTitle}>Scan QR Code</Text>
        <View style={styles.topBarRight} />
      </View>

      {/* Camera / scanner view */}
      {permission.granted ? (
        <View style={styles.cameraContainer}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={scannerState === 'scanning' ? handleBarCodeScanned : undefined}
          />

          {/* Dark overlay with transparent center frame */}
          <View style={styles.overlay}>
            <View style={styles.overlayTop} />
            <View style={styles.overlayMiddle}>
              <View style={styles.overlaySide} />
              {/* Scanner frame */}
              <View style={styles.scanFrame}>
                {/* Corner markers */}
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />

                {/* Animated scan line */}
                {scannerState === 'scanning' && (
                  <Animated.View
                    style={[
                      styles.scanLine,
                      { transform: [{ translateY: scanLineTranslate }] },
                    ]}
                  />
                )}

                {/* Error state inside frame */}
                {scannerState === 'error' && (
                  <View style={styles.errorOverlay}>
                    <Ionicons name="close-circle" size={40} color={theme.colors.error} />
                    <Text style={styles.errorOverlayText}>{errorMessage}</Text>
                  </View>
                )}

                {/* Loading state inside frame */}
                {scanMutation.isPending && (
                  <View style={styles.loadingOverlay}>
                    <ActivityIndicator size="large" color={theme.colors.surface} />
                  </View>
                )}
              </View>
              <View style={styles.overlaySide} />
            </View>
            <View style={styles.overlayBottom} />
          </View>

          {/* Instructions */}
          <View style={styles.cameraInstructions}>
            <Text style={styles.instructionText}>Align QR code within the frame</Text>
          </View>
        </View>
      ) : (
        // No camera permission
        <View style={styles.noPermissionContainer}>
          <Ionicons name="camera-outline" size={56} color={theme.colors.textTertiary} />
          <Text style={styles.noPermissionTitle}>Camera Access Required</Text>
          <Text style={styles.noPermissionSubtitle}>
            Allow camera access to scan QR codes, or enter the code manually below.
          </Text>
          <TouchableOpacity style={styles.grantButton} onPress={requestPermission}>
            <Text style={styles.grantButtonText}>Grant Camera Access</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Bottom panel: session info + manual fallback */}
      <View style={styles.bottomPanel}>
        {scannerState === 'manual' ? (
          <View style={styles.manualEntry}>
            <Text style={styles.manualTitle}>Enter QR Code</Text>
            <View style={styles.manualInputRow}>
              <TextInput
                style={styles.manualInput}
                value={manualCode}
                onChangeText={setManualCode}
                placeholder="Paste or type the QR code"
                placeholderTextColor={theme.colors.textTertiary}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={[
                  styles.manualSubmitButton,
                  (!manualCode.trim() || scanMutation.isPending) && styles.manualSubmitButtonDisabled,
                ]}
                onPress={handleManualSubmit}
                disabled={!manualCode.trim() || scanMutation.isPending}
              >
                {scanMutation.isPending ? (
                  <ActivityIndicator size="small" color={theme.colors.surface} />
                ) : (
                  <Ionicons name="checkmark" size={20} color={theme.colors.surface} />
                )}
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={styles.backToScanLink}
              onPress={() => setScannerState('scanning')}
            >
              <Ionicons name="scan-outline" size={14} color={theme.colors.primary} />
              <Text style={styles.backToScanText}>Back to scanner</Text>
            </TouchableOpacity>
          </View>
        ) : (
          session && (
            <View style={styles.sessionSummary}>
              <View style={styles.sessionSummaryInfo}>
                <Text style={styles.sessionSummaryName}>{session.student_name}</Text>
                <Text style={styles.sessionSummaryDetail}>
                  {session.subject} • {formatTime(session.scheduled_start)}
                </Text>
                <Text style={styles.sessionSummaryLocation} numberOfLines={1}>
                  {session.location_name}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.enterCodeLink}
                onPress={() => setScannerState('manual')}
              >
                <Text style={styles.enterCodeText}>Enter code</Text>
              </TouchableOpacity>
            </View>
          )
        )}
      </View>
    </SafeAreaView>
  );
}

const FRAME_SIZE = 220;
const CORNER_SIZE = 20;
const CORNER_THICKNESS = 3;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#000',
  },
  resultSafeArea: {
    backgroundColor: theme.colors.background,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.sm,
    zIndex: 10,
  },
  topBarTitle: {
    ...theme.typography.body,
    color: theme.colors.surface,
    fontWeight: '600',
    flex: 1,
    textAlign: 'center',
  },
  topBarRight: {
    width: 40,
  },
  cameraContainer: {
    flex: 1,
    position: 'relative',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'column',
  },
  overlayTop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  overlayMiddle: {
    flexDirection: 'row',
    height: FRAME_SIZE,
  },
  overlaySide: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  overlayBottom: {
    flex: 1.2,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  scanFrame: {
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    position: 'relative',
    overflow: 'hidden',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: theme.colors.surface,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
  },
  scanLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: theme.colors.primary,
    opacity: 0.8,
  },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    padding: theme.spacing.lg,
  },
  errorOverlayText: {
    ...theme.typography.bodySmall,
    color: theme.colors.error,
    textAlign: 'center',
    fontWeight: '600',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraInstructions: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingBottom: theme.spacing.xl,
  },
  instructionText: {
    ...theme.typography.body,
    color: theme.colors.surface,
    textAlign: 'center',
  },
  // No permission
  noPermissionContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.lg,
    paddingHorizontal: theme.spacing['2xl'],
    backgroundColor: theme.colors.background,
  },
  noPermissionTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  noPermissionSubtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  grantButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    paddingVertical: theme.spacing.lg,
    paddingHorizontal: theme.spacing['2xl'],
  },
  grantButtonText: {
    ...theme.typography.button,
    color: theme.colors.surface,
  },
  // Bottom panel
  bottomPanel: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing['2xl'],
    paddingVertical: theme.spacing.xl,
    paddingBottom: Platform.OS === 'ios' ? theme.spacing['2xl'] : theme.spacing.xl,
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
  },
  sessionSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  sessionSummaryInfo: {
    flex: 1,
    gap: 2,
  },
  sessionSummaryName: {
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    fontWeight: '600',
  },
  sessionSummaryDetail: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  sessionSummaryLocation: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
  },
  enterCodeLink: {
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.sm,
  },
  enterCodeText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  // Manual entry
  manualEntry: {
    gap: theme.spacing.md,
  },
  manualTitle: {
    ...theme.typography.h3,
    color: theme.colors.textPrimary,
  },
  manualInputRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  manualInput: {
    flex: 1,
    height: 48,
    backgroundColor: theme.colors.background,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing.lg,
    ...theme.typography.body,
    color: theme.colors.textPrimary,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  manualSubmitButton: {
    width: 48,
    height: 48,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualSubmitButtonDisabled: {
    backgroundColor: theme.colors.textTertiary,
  },
  backToScanLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    alignSelf: 'center',
  },
  backToScanText: {
    ...theme.typography.bodySmall,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  // Result screens
  resultContainer: {
    flex: 1,
    paddingHorizontal: theme.spacing['2xl'],
    paddingTop: theme.spacing['2xl'],
    paddingBottom: theme.spacing['4xl'],
    alignItems: 'center',
    gap: theme.spacing.xl,
  },
  successIconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#F0FDF4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    ...theme.typography.h1,
    color: theme.colors.success,
    textAlign: 'center',
  },
  successStudentName: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  successSubtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  resultInfoCard: {
    width: '100%',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
    ...theme.shadows.card,
  },
  resultInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  resultInfoText: {
    ...theme.typography.bodySmall,
    color: theme.colors.textSecondary,
  },
  checkoutTitle: {
    ...theme.typography.h2,
    color: theme.colors.textPrimary,
    textAlign: 'center',
    alignSelf: 'flex-start',
  },
  checkoutConfirmBox: {
    width: '100%',
    backgroundColor: theme.colors.sectionBg,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
  checkoutConfirmLabel: {
    ...theme.typography.body,
    color: theme.colors.primary,
    fontWeight: '600',
    marginBottom: theme.spacing.xs,
  },
  checkoutConfirmItem: {
    ...theme.typography.bodySmall,
    color: theme.colors.textPrimary,
  },
  checkoutActions: {
    width: '100%',
    gap: theme.spacing.md,
  },
  checkoutConfirmButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    paddingVertical: theme.spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
  },
  checkoutConfirmButtonText: {
    ...theme.typography.button,
    color: theme.colors.surface,
  },
  checkoutCancelLink: {
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
  },
  checkoutCancelText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
});
