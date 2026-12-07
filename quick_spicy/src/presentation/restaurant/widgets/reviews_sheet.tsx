import React from 'react';
import { ActivityIndicator, FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FutureProvider, useWatch } from '../../../core/state/riverpod';
import { catalogRemoteDataSourceProvider } from '../../../di/catalog_providers';
import { Icon } from '../../../ui/Icon';
import { Text } from '../../../ui/Text';
import { showModalBottomSheet, useOverlayClose } from '../../../ui/overlay';
import { AppColors, Colors, usePalette } from '../../branding/app_colors';

type Reviews = { reviews: Record<string, any>[]; total: number; average: number };

const _reviewsProvider = FutureProvider.autoDispose.family<Reviews, string>((ref, restaurantId) =>
  ref.read(catalogRemoteDataSourceProvider).getReviews(restaurantId),
);

export interface ReviewsSheetProps {
  restaurantId: string;
  name: string;
}

/** Every rating and review a restaurant has, opened from its rating chip. */
export function ReviewsSheet({ restaurantId, name }: ReviewsSheetProps) {
  const palette = usePalette();
  const close = useOverlayClose();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const async = useWatch(_reviewsProvider(restaurantId));
  const ink = palette.fg('#0F172A');
  const muted = palette.fg('#64748B');

  return (
    <View
      style={{
        backgroundColor: palette.bg(Colors.white),
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingBottom: insets.bottom,
      }}
    >
      <View style={{ height: height * 0.8 }}>
        <View style={{ paddingLeft: 20, paddingRight: 8, paddingTop: 20, paddingBottom: 4, flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, fontSize: 18, fontWeight: '900', color: ink }}>Ratings & reviews</Text>
          <Pressable
            onPress={() => close()}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            hitSlop={4}
          >
            <Icon name="close_rounded" color={ink} size={24} />
          </Pressable>
        </View>
        <View style={{ paddingHorizontal: 20 }}>
          <Text style={{ fontSize: 13, color: muted }}>{name}</Text>
        </View>
        <View style={{ height: 12 }} />
        <View style={{ flex: 1 }}>
          {async.when({
            loading: () => (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator color={AppColors.primary} />
              </View>
            ),
            error: () => (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: muted }}>Could not load reviews.</Text>
              </View>
            ),
            data: (r) => {
              if (r.total === 0) {
                return (
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: muted }}>No ratings yet.</Text>
                  </View>
                );
              }
              const rows: (Record<string, any> | null)[] = [null, ...r.reviews];
              return (
                <FlatList
                  data={rows}
                  keyExtractor={(_, i) => String(i)}
                  contentContainerStyle={{ paddingLeft: 20, paddingRight: 20, paddingBottom: 24 }}
                  ItemSeparatorComponent={() => (
                    // Divider(): 16 tall, 1px line in the middle.
                    <View style={{ height: 16, justifyContent: 'center' }}>
                      <View style={{ height: 1, backgroundColor: palette.line('#F1F5F9') }} />
                    </View>
                  )}
                  renderItem={({ item: review, index: i }) => {
                    if (i === 0 || review == null) {
                      return (
                        <View style={{ paddingBottom: 8, flexDirection: 'row', alignItems: 'center' }}>
                          <Text style={{ fontSize: 34, fontWeight: '900', color: ink }}>{r.average.toFixed(1)}</Text>
                          <View style={{ width: 10 }} />
                          <View>
                            <Stars value={r.average} />
                            <View style={{ height: 2 }} />
                            <Text style={{ fontSize: 12, color: muted }}>
                              {`${r.total} ${r.total === 1 ? 'rating' : 'ratings'}`}
                            </Text>
                          </View>
                        </View>
                      );
                    }
                    const rating = typeof review['rating'] === 'number' ? review['rating'] : 0;
                    const comment = (review['comment'] ?? '').toString().trim();
                    const ratedAt = new Date((review['ratedAt'] ?? '').toString());
                    const when = Number.isNaN(ratedAt.getTime()) ? null : ratedAt;
                    return (
                      <View style={{ paddingVertical: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <Text style={{ flex: 1, fontSize: 14, fontWeight: '800', color: ink }}>
                            {(review['customerName'] ?? 'Customer').toString()}
                          </Text>
                          {when != null && (
                            <Text style={{ fontSize: 11, color: muted }}>
                              {`${when.getDate()}/${when.getMonth() + 1}/${when.getFullYear()}`}
                            </Text>
                          )}
                        </View>
                        <View style={{ height: 4 }} />
                        <Stars value={rating} />
                        {comment.length > 0 && (
                          <>
                            <View style={{ height: 6 }} />
                            <Text style={{ fontSize: 13, lineHeight: 13 * 1.35, color: ink }}>{comment}</Text>
                          </>
                        )}
                      </View>
                    );
                  }}
                />
              );
            },
          })}
        </View>
      </View>
    </View>
  );
}

ReviewsSheet.show = ({ restaurantId, name }: { restaurantId: string; name: string }): Promise<void> =>
  showModalBottomSheet<void>({
    isScrollControlled: true,
    // The surface (context.bg(white), top radius 24) is painted by the sheet.
    backgroundColor: 'transparent',
    borderRadius: 24,
    builder: () => <ReviewsSheet restaurantId={restaurantId} name={name} />,
  }).then(() => undefined);

function Stars({ value }: { value: number }) {
  const stars = [1, 2, 3, 4, 5];
  return (
    <View style={{ flexDirection: 'row' }}>
      {stars.map((i) => (
        <Icon
          key={i}
          name={value >= i ? 'star_rounded' : value >= i - 0.5 ? 'star_half_rounded' : 'star_outline_rounded'}
          size={16}
          color="#F59E0B"
        />
      ))}
    </View>
  );
}
