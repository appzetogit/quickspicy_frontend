import React from 'react';
import { View } from 'react-native';
import { Text } from '../../ui/Text';
import { Icon } from '../../ui/Icon';

/// Marks an order the customer paid extra to have delivered quickly, so the
/// kitchen prepares it first.
export function QuickDeliveryBadge({ large = false }: { large?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        paddingHorizontal: large ? 10 : 7,
        paddingVertical: large ? 5 : 3,
        backgroundColor: '#FFF3E0',
        borderRadius: 6,
        borderWidth: 1,
        borderColor: '#F57C00',
      }}
    >
      <Icon name="bolt_rounded" size={large ? 16 : 13} color="#E65100" />
      <View style={{ width: 2 }} />
      <Text style={{ fontSize: large ? 12 : 10.5, fontWeight: '900', letterSpacing: 0.3, color: '#E65100' }}>
        {large ? 'QUICK DELIVERY — prepare first' : 'QUICK'}
      </Text>
    </View>
  );
}
