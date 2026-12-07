import { rupees } from '../../../core/utils/money';
import React from 'react';
import { View } from 'react-native';
import type { OrderModel } from '../../../data/models/order_model';
import { Text } from '../../../ui/Text';
import { AppColors, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';

/** Dart `rate % 1 == 0 ? rate.toInt() : rate`. */
function rateLabel(rate: number): string {
  return rate % 1 === 0 ? `${Math.trunc(rate)}` : `${rate}`;
}

export function PriceDetailsCard({ order }: { order: OrderModel }) {
  const isDark = useAppTheme().isDark;
  const cardBg = isDark ? AppColors.surfaceDark : AppColors.surfaceLight;
  const primaryTextColor = isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
  const secondaryTextColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const dividerColor = isDark ? AppColors.borderDark : AppColors.dividerLight;
  const greenColor = '#39C96B';

  const computedItemTotal = order.effectiveItemTotal;

  // walletUsed is deliberately excluded: paying from the wallet is a payment
  // METHOD, not a reduction in what the order cost.
  const totalDiscounts = order.couponDiscount + order.rewardDiscount;

  const paymentMethodText =
    order.paymentMethod.length > 0 ? `Paid Via ${order.paymentMethod.toUpperCase()}` : 'Paid Via Online';

  return (
    <View>
      {/* Section Header Title */}
      <View style={{ paddingLeft: 4, paddingBottom: 10 }}>
        <Text style={{ color: secondaryTextColor, fontSize: 13, fontWeight: '700', letterSpacing: 0.8 }}>
          BILL DETAILS
        </Text>
      </View>

      {/* Bill Details Card */}
      <View style={{ width: '100%', backgroundColor: cardBg, borderRadius: 0, padding: 18 }}>
        {/* 1. Food Items List Section */}
        {order.items.map((item, idx) => {
          return (
            <View key={idx} style={{ paddingBottom: 12, flexDirection: 'row', alignItems: 'flex-start' }}>
              {/* Veg/Non-Veg Badge */}
              <VegNonVegBadge isVeg={item.isVeg} />
              <View style={{ width: 10 }} />
              {/* Item Name, Variant, Add-ons & Quantity */}
              <View style={{ flex: 1 }}>
                <Text numberOfLines={2} style={{ color: primaryTextColor, fontSize: 14.5, fontWeight: '500' }}>
                  {`${item.name} x ${item.quantity}`}
                </Text>
                {/* The chosen size and add-ons, under the dish. */}
                {item.variants.length > 0 && (
                  <View style={{ paddingTop: 2 }}>
                    <Text style={{ color: secondaryTextColor, fontSize: 12 }}>{item.variants.join(', ')}</Text>
                  </View>
                )}
                {item.addons.map((addon, i) => (
                  <View key={i} style={{ paddingTop: 2 }}>
                    <Text style={{ color: secondaryTextColor, fontSize: 12 }}>{`+ ${addon}`}</Text>
                  </View>
                ))}
              </View>
              <View style={{ width: 8 }} />
              {/* Item Price */}
              <Text style={{ color: primaryTextColor, fontSize: 14.5, fontWeight: '600' }}>
                {`${rupees(item.lineTotal)}`}
              </Text>
            </View>
          );
        })}

        {order.items.length > 0 && (
          <>
            <View style={{ height: 4 }} />
            <View style={{ height: 1, backgroundColor: dividerColor }} />
            <View style={{ height: 14 }} />
          </>
        )}

        {/* 2. Financial Itemized Breakdown */}
        <BillRow
          label="Item Total"
          value={`${rupees(computedItemTotal)}`}
          valColor={primaryTextColor}
          labelColor={secondaryTextColor}
        />

        {order.packingCharge > 0 ? (
          <BillRow
            label="Restaurant Packaging"
            value={`${rupees(order.packingCharge)}`}
            valColor={primaryTextColor}
            labelColor={secondaryTextColor}
          />
        ) : (
          // No fabricated strike-through: the order records what WAS charged.
          <BillRowWithBadge
            label="Restaurant Packaging"
            strikePrice=""
            badgeText="FREE"
            labelColor={secondaryTextColor}
            badgeColor={greenColor}
          />
        )}

        {order.platformFee > 0 && (
          <BillRow
            label="Platform fee with GST"
            value={`₹${order.platformFee.toFixed(2)}`}
            valColor={primaryTextColor}
            labelColor={secondaryTextColor}
          />
        )}

        {totalDiscounts > 0 && (
          <BillRow
            label="Discount Applied"
            value={`-${rupees(totalDiscounts)}`}
            valColor={greenColor}
            labelColor={greenColor}
          />
        )}

        {order.deliveryCharge > 0 ? (
          <BillRow
            label="Delivery Fee"
            value={`${rupees(order.deliveryCharge)}`}
            valColor={primaryTextColor}
            labelColor={secondaryTextColor}
          />
        ) : (
          <BillRowWithBadge
            label="Delivery Fee"
            strikePrice=""
            badgeText="FREE"
            labelColor={secondaryTextColor}
            badgeColor={greenColor}
          />
        )}

        {order.itemTax > 0 && (
          <BillRow
            label={order.gstRate > 0 ? `GST (${rateLabel(order.gstRate)}%)` : 'GST'}
            value={`₹${order.itemTax.toFixed(2)}`}
            valColor={primaryTextColor}
            labelColor={secondaryTextColor}
          />
        )}
        {order.deliveryFeeGst > 0 && (
          <BillRow
            label={order.deliveryFeeGstRate > 0 ? `Taxes (${rateLabel(order.deliveryFeeGstRate)}%)` : 'Taxes'}
            value={`₹${order.deliveryFeeGst.toFixed(2)}`}
            valColor={primaryTextColor}
            labelColor={secondaryTextColor}
          />
        )}

        <View style={{ height: 12 }} />
        <View style={{ height: 1, backgroundColor: dividerColor }} />
        <View style={{ height: 14 }} />

        {/* 3. Paid Via & Bill Total Footer Row */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: secondaryTextColor, fontSize: 13.5, fontWeight: '500' }}>{paymentMethodText}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ color: primaryTextColor, fontSize: 14.5, fontWeight: '700' }}>Bill Total</Text>
            <View style={{ width: 12 }} />
            <Text style={{ color: primaryTextColor, fontSize: 16, fontWeight: '900' }}>{`${rupees(order.total)}`}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function BillRow({
  label,
  value,
  valColor,
  labelColor,
}: {
  label: string;
  value: string;
  valColor: string;
  labelColor: string;
}) {
  return (
    <View style={{ paddingBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ color: labelColor, fontSize: 13.5, fontWeight: '400' }}>{label}</Text>
      <Text style={{ color: valColor, fontSize: 13.5, fontWeight: '500' }}>{value}</Text>
    </View>
  );
}

function BillRowWithBadge({
  label,
  strikePrice,
  badgeText,
  labelColor,
  badgeColor,
}: {
  label: string;
  strikePrice: string;
  badgeText: string;
  labelColor: string;
  badgeColor: string;
}) {
  return (
    <View style={{ paddingBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ color: labelColor, fontSize: 13.5, fontWeight: '400' }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {/* Skipped when empty: an empty Text plus its gap left a visible notch. */}
        {strikePrice.length > 0 && (
          <>
            <Text style={{ color: withAlpha(labelColor, 0.6), fontSize: 12, textDecorationLine: 'line-through' }}>
              {strikePrice}
            </Text>
            <View style={{ width: 6 }} />
          </>
        )}
        <Text style={{ color: badgeColor, fontSize: 13.5, fontWeight: '700' }}>{badgeText}</Text>
      </View>
    </View>
  );
}

function VegNonVegBadge({ isVeg }: { isVeg: boolean }) {
  const borderColor = isVeg ? '#0F8A4B' : '#E53935';
  const dotColor = isVeg ? '#0F8A4B' : '#E53935';
  return (
    <View
      style={{
        width: 15,
        height: 15,
        borderWidth: 1.5,
        borderColor,
        borderRadius: 3,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* 15 - 2*1.5 border - 2*2.5 padding = 7 */}
      <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: dotColor }} />
    </View>
  );
}
