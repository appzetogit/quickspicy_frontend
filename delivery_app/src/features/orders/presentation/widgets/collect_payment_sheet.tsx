import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import QRCode from 'react-native-qrcode-svg';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { useOverlayClose } from '../../../../ui/overlay';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { useIsDarkMode } from '../../../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';
import { AppConstants } from '../../../../core/constants/app_constants';
import { authControllerProvider } from '../../../auth/application/auth_controller';
import { AuthAuthenticated } from '../../../auth/application/auth_state';
import type { DeliveryOrder } from '../../data/models/delivery_order';
import { ordersRepositoryProvider } from '../../data/orders_repository';
import { rupees } from '../../../../core/utils/money';

export interface CollectPaymentSheetProps {
  order: DeliveryOrder;
}

export function CollectPaymentSheet({ order }: CollectPaymentSheetProps) {
  const ref = useProviderRef();
  const pop = useOverlayClose();
  const insets = useSafeAreaInsets();
  const [collecting, setCollecting] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qrFailed, setQrFailed] = useState(false);
  const [loadingQr, setLoadingQr] = useState(false);
  /** Set when collect/qr answered with the company UPI account instead of Razorpay. */
  const [companyUpi, setCompanyUpi] = useState<{ uri: string; upiId: string; payeeName: string } | null>(null);
  const [utr, setUtr] = useState('');
  /** Set when collect/qr answered with a Cashfree payment link: its QR is shown and checked with the server. */
  const [gatewayQr, setGatewayQr] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  /**
   * Both "Collect Cash Instead" and "Payment Received" (after showing the
   * driver's own QR) hit the same cash-collection API — the backend marks a
   * cash order paid automatically once delivery completes, regardless of how
   * the money was physically handed over, so there's no separate "QR paid"
   * endpoint to call here.
   */
  const confirmCollected = async () => {
    setCollecting(true);
    setError(null);
    const result = await ref.read(ordersRepositoryProvider).collectCash(order.id);
    if (!mounted.current) return;
    await result.when({
      success: async () => {
        setCompleted(true);
        await new Promise((res) => setTimeout(res, 700));
        if (mounted.current) pop(true);
      },
      failure: async (e) => {
        setError(e.message);
        setCollecting(false);
      },
    });
  };

  /**
   * Asks the server which QR to show. Company UPI gets its own QR + manual
   * confirmation; anything else (Razorpay or an error) keeps the rider's own
   * QR flow exactly as before.
   */
  const showQrToCustomer = async () => {
    if (loadingQr) return;
    setLoadingQr(true);
    setError(null);
    const result = await ref.read(ordersRepositoryProvider).collectQr(order.id);
    if (!mounted.current) return;
    setLoadingQr(false);
    const data = result.when({ success: (d) => d, failure: () => null });
    const uri = data?.['upiUri'];
    if (data?.['provider'] === 'company_upi' && typeof uri === 'string' && uri.length > 0) {
      setCompanyUpi({ uri, upiId: String(data['upiId'] ?? ''), payeeName: String(data['payeeName'] ?? '') });
    } else if (data?.['provider'] === 'cashfree' && typeof data['shortUrl'] === 'string' && data['shortUrl'].length > 0) {
      setGatewayQr(String(data['shortUrl']));
    } else {
      setShowQr(true);
    }
  };

  /** Cashfree QR: the server asks Cashfree whether the customer paid. */
  const checkGatewayPaid = async () => {
    if (collecting) return;
    setCollecting(true);
    setError(null);
    const result = await ref.read(ordersRepositoryProvider).paymentStatus(order.id);
    if (!mounted.current) return;
    const status = result.when({ success: (d) => String(d?.['payment']?.['status'] ?? ''), failure: () => '' });
    if (status === 'paid') {
      setCompleted(true);
      await new Promise((res) => setTimeout(res, 700));
      if (mounted.current) pop(true);
      return;
    }
    setError(status === 'failed' ? 'This QR has expired. Show a new QR or collect cash.' : 'Payment not received yet. Ask the customer to finish paying, then check again.');
    setCollecting(false);
  };

  const confirmUpiPaid = async () => {
    if (collecting) return;
    setCollecting(true);
    setError(null);
    const result = await ref.read(ordersRepositoryProvider).confirmUpiPayment(order.id, utr.trim());
    if (!mounted.current) return;
    await result.when({
      success: async () => {
        setCompleted(true);
        await new Promise((res) => setTimeout(res, 700));
        if (mounted.current) pop(true);
      },
      failure: async (e) => {
        setError(e.message);
        setCollecting(false);
      },
    });
  };

  const isDarkMode = useIsDarkMode();
  const textColor = isDarkMode ? AppColors.darkTextPrimary : AppColors.lightTextPrimary;
  const subTextColor = isDarkMode ? Colors.grey400 : Colors.grey600;
  const scaffoldBg = isDarkMode ? AppColors.darkBackground : AppColors.lightBackground;
  const border = isDarkMode ? AppColors.darkBorder : AppColors.lightBorder;
  const authState = useWatch(authControllerProvider);
  const upiQrCode = authState instanceof AuthAuthenticated ? authState.user.upiQrCode : null;

  const primaryButton = (onPress: (() => void) | undefined, icon: React.ReactNode, label: string) => (
    <Pressable
      onPress={onPress}
      disabled={onPress == null}
      style={{
        width: '100%',
        minHeight: h(48),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: onPress == null ? withAlpha(AppColors.primary, 0.45) : AppColors.primary,
        borderRadius: r(16),
        paddingHorizontal: 16,
      }}
    >
      {icon}
      <View style={{ width: 8 }} />
      <Text style={{ fontSize: 15, fontWeight: '800', color: AppColors.onPrimary }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={{ margin: w(12), padding: r(20), backgroundColor: scaffoldBg, borderRadius: r(28) }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: sp(18), fontWeight: '900', color: textColor }}>Collect Payment</Text>
          <Text style={{ fontSize: sp(18), fontWeight: '900', color: AppColors.primary }}>
            {rupees(order.cashToCollect)}
          </Text>
        </View>
        <View style={{ height: h(16) }} />
        {completed ? (
          <View style={{ paddingVertical: h(24), alignItems: 'center' }}>
            <Icon name="check_circle" color={AppColors.success} size={sp(48)} />
            <View style={{ height: h(12) }} />
            <Text style={{ fontWeight: '800', fontSize: sp(15), color: textColor }}>Delivery Completed</Text>
          </View>
        ) : (
          <View style={{ alignItems: 'center' }}>
            {gatewayQr != null ? (
              <>
                <View style={{ padding: r(12), backgroundColor: Colors.white, borderRadius: r(16) }}>
                  <QRCode value={gatewayQr} size={w(200)} />
                </View>
                <View style={{ height: h(12) }} />
                <Text style={{ fontSize: sp(13), fontWeight: '700', color: AppColors.primary, textAlign: 'center' }}>
                  {`Amount ₹${order.cashToCollect.toFixed(2)}`}
                </Text>
                <View style={{ height: h(8) }} />
                <Text style={{ fontSize: sp(12), color: subTextColor, textAlign: 'center' }}>
                  Ask the customer to scan this QR and pay, then check the payment
                </Text>
                <View style={{ height: h(16) }} />
                {primaryButton(
                  collecting ? undefined : () => void checkGatewayPaid(),
                  collecting ? (
                    <ActivityIndicator size="small" color={AppColors.onPrimary} style={{ width: w(16), height: w(16) }} />
                  ) : (
                    <Icon name="check_circle_outline_rounded" size={18} color={AppColors.onPrimary} />
                  ),
                  'Check payment',
                )}
              </>
            ) : companyUpi != null ? (
              <>
                <View style={{ padding: r(12), backgroundColor: Colors.white, borderRadius: r(16) }}>
                  <QRCode value={companyUpi.uri} size={w(200)} />
                </View>
                <View style={{ height: h(12) }} />
                <Text style={{ fontSize: sp(15), fontWeight: '800', color: textColor, textAlign: 'center' }}>
                  {companyUpi.payeeName}
                </Text>
                <Text style={{ fontSize: sp(12), color: subTextColor, textAlign: 'center' }}>{companyUpi.upiId}</Text>
                <View style={{ height: h(4) }} />
                <Text style={{ fontSize: sp(13), fontWeight: '700', color: AppColors.primary, textAlign: 'center' }}>
                  {`Amount ₹${order.cashToCollect.toFixed(2)}`}
                </Text>
                <View style={{ height: h(8) }} />
                <Text style={{ fontSize: sp(12), color: subTextColor, textAlign: 'center' }}>
                  Confirm only after the customer's UPI app shows success
                </Text>
                <View style={{ height: h(12) }} />
                <TextInput
                  value={utr}
                  editable={!collecting}
                  onChangeText={setUtr}
                  maxLength={40}
                  autoCapitalize="characters"
                  placeholder="UTR / UPI reference (optional)"
                  placeholderTextColor={Colors.grey400}
                  style={{
                    width: '100%',
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    fontSize: 14,
                    color: textColor,
                    borderWidth: 1,
                    borderColor: border,
                    borderRadius: r(12),
                  }}
                />
                <View style={{ height: h(12) }} />
                {primaryButton(
                  collecting ? undefined : () => void confirmUpiPaid(),
                  collecting ? (
                    <ActivityIndicator size="small" color={AppColors.onPrimary} style={{ width: w(16), height: w(16) }} />
                  ) : (
                    <Icon name="check_circle_outline_rounded" size={18} color={AppColors.onPrimary} />
                  ),
                  'Customer paid by UPI',
                )}
              </>
            ) : showQr ? (
              <>
                {upiQrCode != null && upiQrCode.length > 0 ? (
                  <View style={{ borderRadius: r(16), overflow: 'hidden' }}>
                    {qrFailed ? (
                      <View style={{ width: w(200), height: w(200), alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name="broken_image" size={sp(50)} color={Colors.grey} />
                      </View>
                    ) : (
                      <Image
                        source={{ uri: AppConstants.resolveMediaUrl(upiQrCode) }}
                        style={{ width: w(200), height: w(200) }}
                        contentFit="contain"
                        onError={() => setQrFailed(true)}
                      />
                    )}
                  </View>
                ) : (
                  <View style={{ paddingVertical: h(12) }}>
                    <Text style={{ fontSize: sp(12), color: subTextColor, textAlign: 'center' }}>
                      No UPI QR code uploaded on your profile yet.
                    </Text>
                  </View>
                )}
                <View style={{ height: h(12) }} />
                <Text style={{ fontSize: sp(12), color: subTextColor, textAlign: 'center' }}>
                  Ask the customer to scan this QR to pay
                </Text>
                <View style={{ height: h(16) }} />
                {primaryButton(
                  collecting ? undefined : () => void confirmCollected(),
                  collecting ? (
                    <ActivityIndicator size="small" color={AppColors.onPrimary} style={{ width: w(16), height: w(16) }} />
                  ) : (
                    <Icon name="check_circle_outline_rounded" size={18} color={AppColors.onPrimary} />
                  ),
                  'Payment Received',
                )}
              </>
            ) : (
              primaryButton(
                loadingQr || collecting ? undefined : () => void showQrToCustomer(),
                loadingQr ? (
                  <ActivityIndicator size="small" color={AppColors.onPrimary} style={{ width: w(16), height: w(16) }} />
                ) : (
                  <Icon name="qr_code_rounded" size={18} color={AppColors.onPrimary} />
                ),
                'Show QR to Customer',
              )
            )}
            {error != null && (
              <>
                <View style={{ height: h(8) }} />
                <Text style={{ color: AppColors.error, fontSize: 12 }}>{error}</Text>
              </>
            )}
            <View style={{ height: h(12) }} />
            <Pressable
              onPress={collecting || loadingQr ? undefined : () => void confirmCollected()}
              disabled={collecting || loadingQr}
              style={{
                width: '100%',
                minHeight: h(48),
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 1.5,
                borderColor: border,
                borderRadius: r(16),
                paddingHorizontal: 16,
                opacity: collecting ? 0.6 : 1,
              }}
            >
              {collecting ? (
                <ActivityIndicator size="small" color={AppColors.primary} style={{ width: w(16), height: w(16) }} />
              ) : (
                <Icon name="money_rounded" size={18} color={textColor} />
              )}
              <View style={{ width: 8 }} />
              <Text style={{ fontSize: 15, fontWeight: '700', color: textColor }}>Collect Cash Instead</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}
