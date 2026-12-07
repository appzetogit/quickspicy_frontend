import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { OrderModel } from '../../../data/models/order_model';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { ImageCategory, SmartImage } from '../../common_widgets/smart_image';

export function RestaurantHeroCard({ order }: { order: OrderModel }) {
  const theme = useAppTheme();
  const palette = usePalette();
  const isDark = theme.isDark;
  const secondaryColor = isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  return (
    <View
      style={[
        {
          marginBottom: 16,
          backgroundColor: isDark ? AppColors.cardDark : palette.bg(Colors.white),
          borderRadius: 24,
        },
        !isDark && {
          shadowColor: '#000000',
          shadowOpacity: 0.078,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        },
      ]}
    >
      <View style={{ borderRadius: 24, overflow: 'hidden' }}>
        {/* Cover Image */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 120 }}>
          <SmartImage url={order.restaurantImage} category={ImageCategory.restaurant} fit="cover" style={StyleSheet.absoluteFill} />
        </View>
        {/* Dark Gradient Overlay */}
        <LinearGradient
          colors={[withAlpha(Colors.black, 0.1), withAlpha(Colors.black, 0.8)]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 120 }}
        />
        <View style={{ padding: 16 }}>
          <View style={{ height: 30 }} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <View
              style={{
                width: 64,
                height: 64,
                backgroundColor: palette.bg(Colors.white),
                borderRadius: 16,
                borderWidth: 2,
                borderColor: palette.line(Colors.white),
                overflow: 'hidden',
              }}
            >
              <SmartImage url={order.restaurantImage} category={ImageCategory.restaurant} fit="cover" width={60} height={60} />
            </View>
            <View style={{ width: 16 }} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 20, fontWeight: '700', color: Colors.white }}>
                  {order.restaurantName}
                </Text>
                {order.restaurantIsVerified && (
                  <View style={{ paddingLeft: 4 }}>
                    <Icon name="verified" color="#448AFF" size={18} />
                  </View>
                )}
              </View>
              <View style={{ height: 4 }} />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Icon name="star_rounded" color={Colors.amber} size={16} />
                <View style={{ width: 4 }} />
                <Text style={{ color: Colors.white, fontSize: 13, fontWeight: '600' }}>
                  {order.restaurantRating > 0 ? order.restaurantRating.toFixed(1) : 'New'}
                </Text>
                {order.compactEtaLabel != null && (
                  <>
                    <Text style={{ color: Colors.white70, fontSize: 13 }}>{'  •  '}</Text>
                    <Icon name="access_time_rounded" color={Colors.white70} size={14} />
                    <View style={{ width: 4 }} />
                    <Text style={{ color: Colors.white, fontSize: 13 }}>{order.compactEtaLabel}</Text>
                  </>
                )}
              </View>
            </View>
          </View>
          {order.restaurantAddress.length > 0 && (
            <>
              <View style={{ height: 16 }} />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Icon name="location_on_rounded" color={secondaryColor} size={16} />
                <View style={{ width: 6 }} />
                <Text numberOfLines={1} style={{ flex: 1, color: secondaryColor, fontSize: 13 }}>
                  {order.restaurantAddress}
                </Text>
                {order.restaurantIsOpen ? (
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      backgroundColor: withAlpha(Colors.green, 0.1),
                      borderRadius: 8,
                    }}
                  >
                    <Text style={{ color: Colors.green, fontSize: 11, fontWeight: '700' }}>Open</Text>
                  </View>
                ) : (
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      backgroundColor: withAlpha(Colors.red, 0.1),
                      borderRadius: 8,
                    }}
                  >
                    <Text style={{ color: Colors.red, fontSize: 11, fontWeight: '700' }}>Closed</Text>
                  </View>
                )}
              </View>
            </>
          )}
        </View>
      </View>
    </View>
  );
}
