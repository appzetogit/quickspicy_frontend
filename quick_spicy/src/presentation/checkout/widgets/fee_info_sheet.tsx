import React from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type TextStyle } from 'react-native';

import { useWatch } from '../../../core/state/riverpod';
import type { DeliveryFeeBand, OrderPricing } from '../../../data/models/order_pricing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';
import { deliveryFeeBandsProvider } from '../viewmodels/checkout_viewmodel';
import { showModalBottomSheet, useOverlayClose } from '../../../ui/overlay';
import { Text } from '../../../ui/Text';

const bodyStyle: TextStyle = {
  fontSize: 13,
  lineHeight: 13 * 1.4,
  color: '#475569',
  fontWeight: '500',
};

function Title({ text }: { text: string }) {
  return (
    <View style={{ alignSelf: 'stretch', alignItems: 'flex-start' }}>
      <Text style={{ fontSize: 18, fontWeight: '900', color: '#0F172A' }}>{text}</Text>
    </View>
  );
}

/// What the "i" beside a bill row opens.
///
/// [delivery] explains the delivery fee from the bill itself — the distance it
/// was charged on, which rule the server applied, and the rate card —
/// rather than a one-line tooltip. Every other charge gets [simple].
export class FeeInfoSheet {
  static delivery({
    pricing,
    freeDeliveryAbove,
  }: {
    pricing: OrderPricing | null | undefined;
    freeDeliveryAbove?: number | null;
  }): Promise<void> {
    return FeeInfoSheet.show(<DeliveryFeeBody pricing={pricing ?? null} freeDeliveryAbove={freeDeliveryAbove ?? null} />);
  }

  static simple({ title, message }: { title: string; message: string }): Promise<void> {
    return FeeInfoSheet.show(
      <View style={{ alignSelf: 'stretch' }}>
        <Title text={title} />
        <View style={{ height: 10 }} />
        <Text style={bodyStyle}>{message}</Text>
      </View>,
    );
  }

  private static show(child: React.ReactNode): Promise<void> {
    // The sheet surface (context.bg(white), 24 top radius) is drawn by
    // SheetFrame so it can follow the theme.
    return showModalBottomSheet<void>({
      isScrollControlled: true,
      backgroundColor: 'transparent',
      borderRadius: 0,
      builder: () => <SheetFrame>{child}</SheetFrame>,
    }).then(() => undefined);
  }
}

function SheetFrame({ children }: { children: React.ReactNode }) {
  const pop = useOverlayClose();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <View
      style={{
        backgroundColor: palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        // SafeArea
        paddingBottom: insets.bottom,
      }}
    >
    <View style={{ maxHeight: height * 0.8 }}>
      <ScrollView contentContainerStyle={{ paddingLeft: 20, paddingTop: 12, paddingRight: 20, paddingBottom: 20, alignItems: 'center' }}>
        <View style={{ width: 40, height: 4, backgroundColor: palette.bg('#E2E8F0'), borderRadius: 2 }} />
        <View style={{ height: 16 }} />
        {children}
        <View style={{ height: 20 }} />
        <Pressable
          onPress={() => pop()}
          style={{
            alignSelf: 'stretch',
            height: 46,
            backgroundColor: AppColors.primary,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 16, letterSpacing: 0.5, color: Colors.white, fontWeight: '800' }}>Got it</Text>
        </Pressable>
      </ScrollView>
    </View>
    </View>
  );
}

function rupees(v: number): string {
  return `₹${v.toFixed(v % 1 === 0 ? 0 : 2)}`;
}

function km(v: number): string {
  return `${v.toFixed(v % 1 === 0 ? 0 : 1)} km`;
}

/// A band's price as the admin set it: flat, or base plus a per-km rate.
function rate(b: DeliveryFeeBand): string {
  return b.feePerKm > 0 ? `${rupees(b.fee)} + ${rupees(b.feePerKm)}/km` : rupees(b.fee);
}

function DeliveryFeeBody({
  pricing,
  freeDeliveryAbove,
}: {
  pricing: OrderPricing | null;
  freeDeliveryAbove: number | null;
}) {
  const palette = usePalette();
  const p = pricing;
  const bands: DeliveryFeeBand[] = useWatch(deliveryFeeBandsProvider).value ?? [];
  const distance = p?.roadDistanceKm ?? null;
  const band = distance == null ? null : (bands.find((b) => b.contains(distance)) ?? null);

  let rule: string;
  const source = p?.deliveryFeeSource;
  if (source === 'free_delivery_threshold') {
    rule =
      freeDeliveryAbove != null
        ? `Free delivery: your order is above ${rupees(freeDeliveryAbove)}, the restaurant's free-delivery amount.`
        : 'Free delivery offered by the restaurant.';
  } else if (source === 'distance') {
    rule =
      band != null
        ? `Your distance is in the ${km(band.minKm)} – ${km(band.maxKm)} band, charged at ${rate(band)}.`
        : 'Charged by distance, using the delivery rates below.';
  } else if (source === 'distance_over_range' && bands.length > 0) {
    const last = bands[bands.length - 1];
    rule = `Your address is beyond ${km(last.maxKm)}, so the rate of the furthest band (${rate(last)}) applies.`;
  } else if (source === 'distance_over_range') {
    rule = 'Your address is beyond the furthest delivery band, so its rate applies.';
  } else {
    rule = 'The road distance to your address could not be worked out, so the standard delivery fee applies.';
  }

  const remaining = freeDeliveryAbove != null && p != null ? freeDeliveryAbove - p.subtotal : null;

  return (
    <View style={{ alignSelf: 'stretch' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Title text="Delivery Fee" />
        </View>
        {p != null && (
          <Text
            style={{
              fontSize: 18,
              fontWeight: '900',
              color: p.deliveryFee === 0 ? palette.fg('#16A34A') : AppColors.primary,
            }}
          >
            {p.deliveryFee === 0 ? 'FREE' : rupees(p.deliveryFee)}
          </Text>
        )}
      </View>
      <View style={{ height: 6 }} />
      <Text style={bodyStyle}>
        Depends on how far the restaurant is from you.
      </Text>
      <View style={{ height: 16 }} />

      <Section title="How your fee was worked out">
        <FeeLine label="Road distance" value={distance != null ? km(distance) : 'Not available'} />
        <View style={{ height: 8 }} />
        <Text style={bodyStyle}>{rule}</Text>
        {p != null && (
          <>
            <View style={{ height: 22, justifyContent: 'center' }}>
              <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: palette.line('#E2E8F0') }} />
            </View>
            {p.deliverySurgeFee > 0 && (
              <>
                <FeeLine label="Distance charge" value={rupees(p.deliveryFee - p.deliverySurgeFee)} />
                <View style={{ height: 6 }} />
                <FeeLine label="Surge (high demand)" value={`+ ${rupees(p.deliverySurgeFee)}`} />
                <View style={{ height: 6 }} />
              </>
            )}
            <FeeLine label="Delivery fee" value={rupees(p.deliveryFee)} bold={p.deliverySurgeFee > 0} />
            {p.deliveryFeeGst > 0 && (
              <>
                <View style={{ height: 6 }} />
                <FeeLine
                  label={
                    p.deliveryFeeGstRate > 0
                      ? `GST on delivery (${p.deliveryFeeGstRate.toFixed(p.deliveryFeeGstRate % 1 === 0 ? 0 : 1)}%)`
                      : 'GST on delivery'
                  }
                  value={rupees(p.deliveryFeeGst)}
                />
              </>
            )}
            {p.quickDeliveryFee > 0 && (
              <>
                <View style={{ height: 6 }} />
                <FeeLine label="Express delivery" value={rupees(p.quickDeliveryFee)} />
              </>
            )}
          </>
        )}
      </Section>

      {bands.length > 0 && (
        <>
          <View style={{ height: 12 }} />
          <Section title="Delivery rates">
            {bands.map((b, i) => (
              <React.Fragment key={i}>
                <FeeLine label={`${km(b.minKm)} – ${km(b.maxKm)}`} value={rate(b)} bold={b === band} />
                {b !== bands[bands.length - 1] && <View style={{ height: 6 }} />}
              </React.Fragment>
            ))}
          </Section>
        </>
      )}

      {remaining != null && remaining > 0 && (p?.deliveryFee ?? 0) > 0 && (
        <>
          <View style={{ height: 12 }} />
          <View
            style={{
              alignSelf: 'stretch',
              padding: 12,
              backgroundColor: palette.bg('#F0FDF4'),
              borderRadius: 12,
            }}
          >
            <Text style={{ fontSize: 12.5, fontWeight: '700', color: palette.fg('#15803D') }}>
              {`Add items worth ${rupees(remaining)} more to get free delivery from this restaurant.`}
            </Text>
          </View>
        </>
      )}
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const palette = usePalette();
  return (
    <View
      style={{
        alignSelf: 'stretch',
        padding: 14,
        backgroundColor: palette.bg('#F8FAFC'),
        borderRadius: 14,
        borderWidth: 1,
        borderColor: palette.line('#E2E8F0'),
      }}
    >
      <Text style={{ fontSize: 13.5, fontWeight: '800', color: palette.fg('#0F172A') }}>{title}</Text>
      <View style={{ height: 10 }} />
      {children}
    </View>
  );
}

function FeeLine({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  const palette = usePalette();
  const weight = bold ? '900' : '600';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13, color: palette.fg('#475569'), fontWeight: weight }}>{label}</Text>
      </View>
      <Text style={{ fontSize: 13, color: palette.fg('#0F172A'), fontWeight: bold ? '900' : '800' }}>{value}</Text>
    </View>
  );
}
