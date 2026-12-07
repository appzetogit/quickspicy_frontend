import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { showModalBottomSheet, useOverlayClose } from '../../../../ui/overlay';
import { Colors } from '../../../../presentation/branding/app_colors';
import { AppConstants } from '../../../../core/constants/app_constants';
import { AppColors } from '../../../../core/theme/app_colors';
import type { CashLimitError } from '../../../../core/error/result';

function rupees(v: number): string {
  return `₹${v.toFixed(v % 1 === 0 ? 0 : 2)}`;
}

/**
 * "Deposit cash first": the rider holds more cash than the limit, so no
 * orders until they pay it in -- online now, or at the office, where an admin
 * records it and the app starts getting orders again.
 */
export function showCashLimitSheet(block: CashLimitError, { onPayOnline }: { onPayOnline: () => void }): Promise<void> {
  return showModalBottomSheet<void>({
    isDismissible: true,
    borderRadius: 24,
    builder: () => <_CashLimitSheet block={block} onPayOnline={onPayOnline} />,
  }).then(() => undefined);
}

function _CashLimitSheet({ block, onPayOnline }: { block: CashLimitError; onPayOnline: () => void }) {
  const pop = useOverlayClose();
  return (
    <View style={{ paddingLeft: 20, paddingRight: 20, paddingTop: 20, paddingBottom: 16 }}>
      <Icon name="account_balance_wallet_outlined" size={40} color="#DC2626" />
      <View style={{ height: 10 }} />
      <Text style={{ fontSize: 20, fontWeight: '900' }}>Deposit cash to get orders</Text>
      <View style={{ height: 8 }} />
      <Text style={{ fontSize: 14, lineHeight: 14 * 1.4, color: '#475569' }}>
        {block.limit > 0
          ? `You are holding ${rupees(block.cashInHand)} in cash. The limit is ${rupees(block.limit)}. ` +
            `Deposit at least ${rupees(block.minimumDeposit)} to go online again.`
          : block.message}
      </Text>
      <View style={{ height: 18 }} />
      <Pressable
        onPress={() => {
          pop();
          onPayOnline();
        }}
        style={{
          width: '100%',
          height: 50,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          // Brand colour (was a hardcoded teal).
          backgroundColor: AppColors.primary,
          borderRadius: 12,
        }}
      >
        <Icon name="payment_rounded" size={18} color={Colors.white} />
        <View style={{ width: 8 }} />
        <Text style={{ fontWeight: '800', color: Colors.white, fontSize: 15 }}>Pay online now</Text>
      </Pressable>
      <View style={{ height: 12 }} />
      <View style={{ width: '100%', padding: 12, backgroundColor: '#F1F5F9', borderRadius: 12 }}>
        <Text style={{ fontSize: 13, lineHeight: 13 * 1.4, color: '#334155' }}>
          {`No online payment? Pay the cash at the ${AppConstants.brandName} office. Once the team marks it as paid, ` +
            'your app starts getting orders again.'}
        </Text>
      </View>
    </View>
  );
}
