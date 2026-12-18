import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, View, useWindowDimensions } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, type LatLng } from 'react-native-maps';
import * as Location from 'expo-location';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { showDialog, showModalBottomSheet, showSnackBar, useOverlayClose } from '../../../../ui/overlay';
import { useProviderRef, useWatch, type WidgetRef } from '../../../../core/state/riverpod';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppConstants } from '../../../../config/constants/app_constants';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import type { PendingChange, RestaurantModel } from '../../../auth/domain/restaurant_model';
import { askImageSource, ImagePickerTile, pickImageWithSourceSheet } from '../../../registration/presentation/widgets/image_picker_tile';
import { LabeledTextField } from '../../../registration/presentation/widgets/labeled_text_field';
import { DatePickerDialog } from '../../../registration/presentation/views/steps/step3_documents';
import type { XFile } from '../../../registration/domain/registration_form_data';
import { restaurantRepositoryProvider } from '../../../restaurant_profile/data/restaurant_repository';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';
import { EditFieldSpec, showEditFieldSheet } from '../../../restaurant_profile/presentation/widgets/edit_field_sheet';
import { restaurantMediaControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_media_controller';
import { AppRefreshIndicator } from '../../../../core/widgets/app_refresh_indicator';

const secondaryText = (theme: AppThemeData) =>
  theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

export function OutletInfoScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const restaurantAsync = useWatch(restaurantProfileControllerProvider);
  const onSurface = theme.colorScheme.onSurface;
  const current = restaurantAsync.value;
  // The profile is cached from app start; ratings and change-request
  // decisions arrive later, so re-read it (without a spinner) on open.
  useEffect(() => {
    void ref.read(restaurantProfileControllerProvider.notifier).refreshSilently();
  }, [ref]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top, backgroundColor: theme.scaffoldBackgroundColor }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
          <Pressable
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" color={onSurface} />
          </Pressable>
          <View style={{ width: 12 }} />
          <Text style={{ flex: 1, color: onSurface, fontWeight: '700', fontSize: 18 }}>Outlet info</Text>
          {current != null && (
            <View style={{ paddingRight: 16 }}>
              <Text style={{ color: secondaryText(theme), fontSize: 13 }}>
                {`ID: ${current.displayCode}`}
              </Text>
            </View>
          )}
        </View>
      </View>
      {restaurantAsync.when({
        loading: () => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={theme.colorScheme.primary} />
          </View>
        ),
        error: (error) => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ padding: 24 }}>
              <Text style={{ textAlign: 'center' }}>
                {error instanceof ApiException ? error.message : 'Failed to load outlet info.'}
              </Text>
            </View>
          </View>
        ),
        data: (restaurant) => (
          <AppRefreshIndicator
            onRefresh={() => ref.read(restaurantProfileControllerProvider.notifier).refresh()}
            child={
              <ScrollView style={{ flex: 1 }}>
                <Banner restaurant={restaurant} />
                <LogoCard restaurant={restaurant} />
                <View style={{ height: 24 }} />
                <View style={{ paddingHorizontal: 16 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Icon name="info_outline" color={AppColors.primary} size={24} />
                    <View style={{ width: 8 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', fontSize: 16, color: onSurface }}>Restaurant Information</Text>
                      <View style={{ height: 2 }} />
                      <Text style={{ color: secondaryText(theme), fontSize: 12 }}>
                        All onboarding and profile details at one place.
                      </Text>
                    </View>
                  </View>
                  <View style={{ height: 24 }} />
                  <PendingChangeBanner title="Profile changes" change={restaurant.pendingProfileChange} />
                  <PendingChangeBanner title="Bank & UPI change" change={restaurant.pendingBankChange} />
                  <RestaurantNameCard restaurant={restaurant} />
                  <View style={{ height: 16 }} />
                  <BasicDetailsCard restaurant={restaurant} />
                  <View style={{ height: 16 }} />
                  <AddressCard restaurant={restaurant} />
                  <View style={{ height: 16 }} />
                  <ComplianceCard restaurant={restaurant} />
                  <View style={{ height: 16 }} />
                  <BankDetailsCard restaurant={restaurant} />
                  <View style={{ height: 16 }} />
                  <MediaCard />
                  <View style={{ height: 32 + insets.bottom }} />
                </View>
              </ScrollView>
            }
          />
        ),
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function showError(error: unknown) {
  const message = error instanceof ApiException ? error.message : 'Something went wrong. Please try again.';
  showSnackBar({ message, backgroundColor: AppColors.error });
}

/**
 * Sends only the fields that changed: the sheet returns every field, and an
 * unchanged one still went into the approval request as an "edit".
 * An approved restaurant's name / contact / bank edits are held for admin
 * review, so "Saved." with the old values still on screen read as a failed
 * edit — the message now says what actually happened.
 */
async function saveProfile(ref: WidgetRef, result: Record<string, string>, fields: EditFieldSpec[]) {
  const patch: Record<string, string> = {};
  for (const f of fields) {
    if (result[f.key] !== undefined && result[f.key] !== f.initialValue.trim()) patch[f.key] = result[f.key];
  }
  if (Object.keys(patch).length === 0) {
    showSnackBar({ message: 'No changes to save.' });
    return;
  }
  try {
    const held = await ref.read(restaurantProfileControllerProvider.notifier).updateProfile(patch);
    showSnackBar({ message: held ? 'Sent for approval. Your changes go live once Quick Spicy approves them.' : 'Saved.' });
  } catch (e) {
    showError(e);
  }
}

/** "Awaiting approval" / "Rejected" strip for a held profile or bank edit. */
function PendingChangeBanner({ title, change }: { title: string; change: PendingChange | null | undefined }) {
  if (change == null || (change.status !== 'pending' && change.status !== 'rejected')) return null;
  const pending = change.isPending;
  const color = pending ? Colors.orange700 : AppColors.error;
  const what = change.fields.length > 0 ? change.fields.join(', ') : 'your details';
  return (
    <View
      style={{
        flexDirection: 'row',
        padding: 12,
        borderRadius: 12,
        marginBottom: 16,
        backgroundColor: withAlpha(color, 0.08),
        borderWidth: 1,
        borderColor: withAlpha(color, 0.3),
      }}
    >
      <Icon name={pending ? 'hourglass_top' : 'error_outline'} color={color} size={20} />
      <View style={{ width: 8 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', fontSize: 13, color }}>
          {pending ? `${title} awaiting approval` : `${title} not approved`}
        </Text>
        <Text style={{ fontSize: 12, color: Colors.black54 }}>
          {pending
            ? `${what}. Your current details stay live until Quick Spicy approves.`
            : change.rejectionReason.length > 0
              ? `${what}: ${change.rejectionReason}`
              : `${what}. Edit and send again.`}
        </Text>
      </View>
    </View>
  );
}

function maskAccount(accountNumber: string): string {
  if (accountNumber.length === 0) return 'Not set';
  if (accountNumber.length <= 4) return accountNumber;
  return `•••• •••• ${accountNumber.substring(accountNumber.length - 4)}`;
}

function resolveMediaUrl(path: string): string {
  return AppConstants.resolveMediaUrl(path);
}

/** Material AlertDialog with text actions (the last one optionally red). */
function confirmDialog({
  title,
  content,
  cancel,
  confirm,
  confirmColor,
}: {
  title: string;
  content: string;
  cancel: string;
  confirm: string;
  confirmColor?: string;
}): Promise<boolean | undefined> {
  return showDialog<boolean>({
    builder: (close) => <AlertBody {...{ title, content, cancel, confirm, confirmColor, close }} />,
  });
}

function AlertBody({
  title,
  content,
  cancel,
  confirm,
  confirmColor,
  close,
}: {
  title: string;
  content: string;
  cancel: string;
  confirm: string;
  confirmColor?: string;
  close: (v?: boolean) => void;
}) {
  const theme = useAppTheme();
  return (
    <View>
      <Text style={{ fontSize: 24, color: theme.colorScheme.onSurface }}>{title}</Text>
      <View style={{ height: 16 }} />
      <Text style={{ color: withAlpha(theme.colorScheme.onSurface, 0.8) }}>{content}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 24, gap: 8 }}>
        <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ color: theme.colorScheme.primary, fontWeight: '500' }}>{cancel}</Text>
        </Pressable>
        <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ color: confirmColor ?? theme.colorScheme.primary, fontWeight: '500' }}>{confirm}</Text>
        </Pressable>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Banner + logo card
// ---------------------------------------------------------------------------

function Banner({ restaurant }: { restaurant: RestaurantModel }) {
  if (restaurant.isApproved) return null;

  const message = restaurant.isRejected
    ? restaurant.rejectionReason.length > 0
      ? restaurant.rejectionReason
      : 'Your application was rejected. Please contact support.'
    : "Your restaurant is still under review — customers can't order from you yet.";

  return (
    <LinearGradient
      colors={['#43305D', '#704478']}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={{ width: '100%', paddingTop: 24, paddingBottom: 24, paddingHorizontal: 16, alignItems: 'center' }}
    >
      <Text style={{ textAlign: 'center', color: Colors.white, fontSize: 22, fontWeight: '700', lineHeight: 22 * 1.2 }}>
        {restaurant.isRejected ? 'Application Rejected' : "We'll be there soon - hang tight!"}
      </Text>
      <View style={{ height: 12 }} />
      <Text style={{ textAlign: 'center', color: Colors.white, fontSize: 14, lineHeight: 14 * 1.4 }}>{message}</Text>
    </LinearGradient>
  );
}

function LogoPlaceholder() {
  return (
    <View style={{ width: 64, height: 64, backgroundColor: AppColors.primary, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="storefront" color={Colors.white70} />
    </View>
  );
}

function LogoCard({ restaurant }: { restaurant: RestaurantModel }) {
  const ref = useProviderRef();
  const [logoFailed, setLogoFailed] = useState(false);

  const onChangeLogo = async () => {
    if (restaurant.isApproved) {
      const confirmed = await confirmDialog({
        title: 'Change restaurant logo?',
        content:
          'Your restaurant is currently approved. Changing the logo will send your ' +
          'profile back for admin review, and ordering will pause until re-approved.',
        cancel: 'Cancel',
        confirm: 'Continue',
      });
      if (confirmed !== true) return;
    }
    const file = await pickImageWithSourceSheet();
    if (file == null) return;
    try {
      await ref.read(restaurantProfileControllerProvider.notifier).uploadProfileImage(file);
      showSnackBar({ message: 'Logo updated.' });
    } catch (e) {
      showError(e);
    }
  };

  return (
    <View style={{ transform: [{ translateY: restaurant.isApproved ? 0 : -20 }], paddingHorizontal: 16 }}>
      <LinearGradient
        colors={[AppColors.primarySurfaceStrong, AppColors.primarySurface]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ width: '100%', padding: 16, borderRadius: 16 }}
      >
        <View style={{ position: 'absolute', right: 0, bottom: 0, opacity: 0.15 }}>
          <Image
            source={require('../../../../../assets/images/shop_man.webp')}
            style={{ width: 130, height: 130 }}
            contentFit="contain"
          />
        </View>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <View style={{ borderRadius: 12, overflow: 'hidden' }}>
              {restaurant.profileImage.length > 0 && !logoFailed ? (
                <Image
                  source={{ uri: restaurant.profileImage }}
                  style={{ width: 64, height: 64 }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <LogoPlaceholder />
              )}
            </View>
            <View style={{ width: 12 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: 18, color: Colors.black87 }}>
                {restaurant.restaurantName.length > 0 ? restaurant.restaurantName : '—'}
              </Text>
              <View style={{ height: 6 }} />
              {restaurant.isApproved && (
                <View
                  style={{
                    alignSelf: 'flex-start',
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    backgroundColor: Colors.green100,
                    borderRadius: 12,
                  }}
                >
                  <Icon name="check_circle" color={Colors.green600} size={14} />
                  <View style={{ width: 4 }} />
                  <Text style={{ color: Colors.green700, fontSize: 12, fontWeight: '700' }}>Verified</Text>
                </View>
              )}
            </View>
            <Pressable
              onPress={onChangeLogo}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 10,
                paddingVertical: 8,
                backgroundColor: Colors.white,
                borderRadius: 20,
              }}
            >
              <Icon name="camera_alt_outlined" size={16} color={Colors.black87} />
              <View style={{ width: 4 }} />
              <Text style={{ color: Colors.black87, fontWeight: '700', fontSize: 12 }}>Change logo</Text>
            </Pressable>
          </View>
          <View style={{ height: 16 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 8,
                paddingVertical: 4,
                backgroundColor: AppColors.primary,
                borderRadius: 6,
              }}
            >
              <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 12 }}>
                {restaurant.totalRatings > 0 ? restaurant.rating.toFixed(1) : 'New'}
              </Text>
              {restaurant.totalRatings > 0 && (
                <>
                  <View style={{ width: 2 }} />
                  <Icon name="star" color={Colors.white} size={12} />
                </>
              )}
            </View>
            <View style={{ width: 8 }} />
            <Text style={{ fontWeight: '700', fontSize: 12, color: Colors.black87 }}>
              {`${restaurant.totalRatings} ${restaurant.totalRatings === 1 ? 'Rating' : 'Ratings'}`}
            </Text>
            {/* Only true while nobody has rated yet. */}
            {restaurant.totalRatings === 0 && (
              <>
                <View style={{ width: 8 }} />
                <Text style={{ color: Colors.grey, fontSize: 12 }}>|</Text>
                <View style={{ width: 8 }} />
                <Text style={{ color: Colors.black54, fontSize: 12 }}>Be the first to review!</Text>
              </>
            )}
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Info cards
// ---------------------------------------------------------------------------

function RestaurantNameCard({ restaurant }: { restaurant: RestaurantModel }) {
  const ref = useProviderRef();
  return (
    <InfoCard
      title="Restaurant name"
      showApprovedBadge={restaurant.isApproved}
      onEdit={async () => {
        const fields = [
          new EditFieldSpec({
            key: 'restaurantName',
            label: 'Restaurant name',
            initialValue: restaurant.restaurantName,
          }),
        ];
        const result = await showEditFieldSheet({ title: 'Edit restaurant name', fields });
        if (result == null) return;
        await saveProfile(ref, result, fields);
      }}
    >
      <DetailRow label="Restaurant Name" value={restaurant.restaurantName} icon="storefront_outlined" showDivider={false} />
    </InfoCard>
  );
}

function BasicDetailsCard({ restaurant }: { restaurant: RestaurantModel }) {
  const ref = useProviderRef();
  return (
    <InfoCard
      title="Basic details"
      showApprovedBadge={restaurant.isApproved}
      onEdit={async () => {
        const fields = [
          new EditFieldSpec({ key: 'ownerName', label: 'Owner name', initialValue: restaurant.ownerName }),
          new EditFieldSpec({
            key: 'primaryContactNumber',
            label: 'Primary contact',
            initialValue: restaurant.primaryContactNumber,
            keyboardType: 'phone-pad',
          }),
          new EditFieldSpec({
            key: 'ownerEmail',
            label: 'Email',
            initialValue: restaurant.ownerEmail,
            keyboardType: 'email-address',
          }),
        ];
        const result = await showEditFieldSheet({ title: 'Edit basic details', fields });
        if (result == null) return;
        await saveProfile(ref, result, fields);
      }}
    >
      <DetailRow label="Owner name" value={restaurant.ownerName} icon="person_outline" />
      <View style={{ height: 12 }} />
      <DetailRow label="Primary contact" value={restaurant.primaryContactNumber} icon="phone_outlined" />
      <View style={{ height: 12 }} />
      <DetailRow
        label="Email"
        value={restaurant.ownerEmail.length === 0 ? 'Not set' : restaurant.ownerEmail}
        icon="mail_outline"
        showDivider={false}
      />
    </InfoCard>
  );
}

function AddressCard({ restaurant }: { restaurant: RestaurantModel }) {
  return (
    <InfoCard
      title="Address and location"
      showApprovedBadge={false}
      onEdit={() =>
        void showModalBottomSheet<void>({
          isScrollControlled: true,
          backgroundColor: 'transparent',
          borderRadius: 24,
          builder: () => <LocationEditSheet restaurant={restaurant} />,
        })
      }
    >
      <DetailRow
        label="Full address"
        value={restaurant.fullAddress.length > 0 ? restaurant.fullAddress : 'Not set yet'}
        isVertical
      />
      {restaurant.hasPendingLocationUpdate && (
        <>
          <View style={{ height: 16 }} />
          <Text style={{ color: AppColors.warningDark, fontSize: 12, fontWeight: '600' }}>
            A location update is pending admin review.
          </Text>
        </>
      )}
    </InfoCard>
  );
}

function ComplianceCard({ restaurant }: { restaurant: RestaurantModel }) {
  return (
    <InfoCard
      title="Compliance details"
      showApprovedBadge={restaurant.isApproved}
      onEdit={() =>
        void showModalBottomSheet<void>({
          isScrollControlled: true,
          backgroundColor: 'transparent',
          borderRadius: 24,
          builder: () => <ComplianceEditSheet restaurant={restaurant} />,
        })
      }
    >
      <DetailRow
        label="PAN number"
        value={restaurant.panNumber.length === 0 ? 'Not set' : restaurant.panNumber}
        icon="credit_card_outlined"
      />
      <View style={{ height: 12 }} />
      <DetailRow label="GST registered" value={restaurant.gstRegistered ? 'Yes' : 'No'} icon="receipt_long_outlined" />
      <View style={{ height: 12 }} />
      <DetailRow
        label="FSSAI number"
        value={restaurant.fssaiNumber.length === 0 ? 'Not set' : restaurant.fssaiNumber}
        icon="shield_outlined"
      />
      <View style={{ height: 12 }} />
      <DetailRow
        label="FSSAI expiry"
        value={
          restaurant.fssaiExpiry.length === 0
            ? 'Not set'
            : new Date(restaurant.fssaiExpiry).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
        }
        icon="event_outlined"
        showDivider={false}
      />
    </InfoCard>
  );
}

function BankDetailsCard({ restaurant }: { restaurant: RestaurantModel }) {
  const ref = useProviderRef();
  return (
    <InfoCard
      title="Bank and UPI details"
      showApprovedBadge={restaurant.isApproved}
      onEdit={async () => {
        const fields = [
          new EditFieldSpec({
            key: 'accountHolderName',
            label: 'Account holder',
            initialValue: restaurant.accountHolderName,
          }),
          new EditFieldSpec({
            key: 'accountNumber',
            label: 'Account number',
            initialValue: restaurant.accountNumber,
            keyboardType: 'number-pad',
          }),
          new EditFieldSpec({ key: 'ifscCode', label: 'IFSC code', initialValue: restaurant.ifscCode }),
          new EditFieldSpec({ key: 'upiId', label: 'UPI ID', initialValue: restaurant.upiId }),
        ];
        const result = await showEditFieldSheet({ title: 'Edit bank & UPI details', fields });
        if (result == null) return;
        await saveProfile(ref, result, fields);
      }}
    >
      <DetailRow
        label="Account holder"
        value={restaurant.accountHolderName.length === 0 ? 'Not set' : restaurant.accountHolderName}
        icon="person_outline"
      />
      <View style={{ height: 12 }} />
      <DetailRow label="Account number" value={maskAccount(restaurant.accountNumber)} icon="account_balance_outlined" />
      <View style={{ height: 12 }} />
      <DetailRow
        label="IFSC code"
        value={restaurant.ifscCode.length === 0 ? 'Not set' : restaurant.ifscCode}
        icon="pin_outlined"
      />
      <View style={{ height: 12 }} />
      <DetailRow
        label="UPI ID"
        value={restaurant.upiId.length === 0 ? 'Not set' : restaurant.upiId}
        icon="qr_code_outlined"
        showDivider={false}
      />
    </InfoCard>
  );
}

function NetImage({ uri, iconSize }: { uri: string; iconSize?: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="broken_image" color={Colors.grey} size={iconSize} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={{ width: '100%', height: '100%' }}
      contentFit="cover"
      cachePolicy="memory-disk"
      onError={() => setFailed(true)}
    />
  );
}

function MediaCard() {
  const ref = useProviderRef();
  const mediaState = useWatch(restaurantMediaControllerProvider);

  return (
    <InfoCard title="Restaurant media" showApprovedBadge={false} hideEdit>
      {mediaState.when({
        loading: () => (
          <View style={{ alignItems: 'center' }}>
            <ActivityIndicator color={AppColors.primary} />
          </View>
        ),
        error: (err) => <Text style={{ color: Colors.red }}>{`Failed to load media: ${String(err)}`}</Text>,
        data: (media) => (
          <View>
            <Text style={{ fontWeight: '700', fontSize: 14 }}>Cover Image</Text>
            <View style={{ height: 8 }} />
            <Pressable
              onPress={async () => {
                const file = await pickImageWithSourceSheet();
                if (file == null) return;
                try {
                  await ref.read(restaurantMediaControllerProvider.notifier).uploadCoverImage(file);
                  showSnackBar({ message: 'Cover image updated.' });
                } catch (e) {
                  showError(e);
                }
              }}
              style={{
                width: '100%',
                height: 140,
                backgroundColor: Colors.grey100,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: Colors.grey300,
                overflow: 'hidden',
              }}
            >
              {media.coverImage.length > 0 ? (
                <NetImage key={media.coverImage} uri={resolveMediaUrl(media.coverImage)} />
              ) : (
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="add_photo_alternate_outlined" size={32} color={Colors.grey600} />
                  <View style={{ height: 8 }} />
                  <Text style={{ color: Colors.grey600, fontSize: 12, fontWeight: '600' }}>Add Cover Image</Text>
                </View>
              )}
            </Pressable>
            <View style={{ height: 24 }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontWeight: '700', fontSize: 14 }}>Gallery Images</Text>
              <Text style={{ color: Colors.grey600, fontSize: 12, fontWeight: '600' }}>
                {`${media.galleryImages.length}/${media.maxGalleryImages}`}
              </Text>
            </View>
            <View style={{ height: 8 }} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {media.galleryImages.map((url: string) => (
                <View key={url} style={{ width: 80, height: 80 }}>
                  <View
                    style={{
                      width: 80,
                      height: 80,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: Colors.grey300,
                      overflow: 'hidden',
                    }}
                  >
                    <NetImage uri={resolveMediaUrl(url)} />
                  </View>
                  <Pressable
                    style={{ position: 'absolute', top: -4, right: -4 }}
                    onPress={async () => {
                      const confirm = await confirmDialog({
                        title: 'Delete Image?',
                        content: 'Are you sure you want to delete this image?',
                        cancel: 'Cancel',
                        confirm: 'Delete',
                        confirmColor: Colors.red,
                      });
                      if (confirm !== true) return;
                      try {
                        await ref.read(restaurantMediaControllerProvider.notifier).deleteGalleryImage(url);
                      } catch (e) {
                        showError(e);
                      }
                    }}
                  >
                    <View style={{ padding: 2, backgroundColor: Colors.white, borderRadius: 12 }}>
                      <Icon name="cancel" color={Colors.red} size={20} />
                    </View>
                  </Pressable>
                </View>
              ))}
              {media.galleryImages.length < media.maxGalleryImages && (
                <Pressable
                  onPress={async () => {
                    const source = await askImageSource();
                    if (source == null) return;
                    if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
                    // Camera adds one photo at a time; the gallery can add several.
                    const picked =
                      source === 'camera'
                        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.82 })
                        : await ImagePicker.launchImageLibraryAsync({
                            mediaTypes: ['images'],
                            allowsMultipleSelection: true,
                            selectionLimit: media.maxGalleryImages - media.galleryImages.length,
                          });
                    const images = picked.canceled ? [] : picked.assets;
                    if (images.length === 0) return;
                    try {
                      await ref.read(restaurantMediaControllerProvider.notifier).uploadGalleryImages(images);
                      showSnackBar({ message: 'Gallery images uploaded.' });
                    } catch (e) {
                      showError(e);
                    }
                  }}
                  style={{
                    width: 80,
                    height: 80,
                    backgroundColor: Colors.grey100,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: Colors.grey300,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="add_photo_alternate_outlined" color={Colors.grey600} />
                  <View style={{ height: 4 }} />
                  <Text style={{ color: Colors.grey600, fontSize: 10, fontWeight: '600' }}>Add</Text>
                </Pressable>
              )}
            </View>
          </View>
        ),
      })}
    </InfoCard>
  );
}

function InfoCard({
  title,
  titleIcon,
  showApprovedBadge,
  children,
  hideEdit = false,
  onEdit,
}: {
  title: string;
  titleIcon?: string;
  showApprovedBadge: boolean;
  children: React.ReactNode;
  hideEdit?: boolean;
  onEdit?: () => void;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        width: '100%',
        padding: 16,
        backgroundColor: theme.cardColor,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.3),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {titleIcon != null && (
          <>
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: withAlpha(AppColors.primary, 0.1),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name={titleIcon} color={AppColors.primary} size={20} />
            </View>
            <View style={{ width: 12 }} />
          </>
        )}
        <Text style={{ fontWeight: '700', fontSize: 15, color: theme.colorScheme.onSurface }}>{title}</Text>
        {showApprovedBadge && (
          <>
            <View style={{ width: 8 }} />
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                backgroundColor: withAlpha(AppColors.primary, 0.1),
                borderRadius: 12,
              }}
            >
              <Text style={{ color: AppColors.primary, fontSize: 10, fontWeight: '700' }}>Approved</Text>
            </View>
          </>
        )}
        <View style={{ flex: 1 }} />
        {!hideEdit && (
          <Pressable
            onPress={onEdit}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 12,
              paddingVertical: 6,
              backgroundColor: withAlpha(AppColors.primary, 0.1),
              borderRadius: 20,
            }}
          >
            <Icon name="edit" size={14} color={AppColors.primary} />
            <View style={{ width: 4 }} />
            <Text style={{ color: AppColors.primary, fontWeight: '700', fontSize: 13 }}>Edit</Text>
          </Pressable>
        )}
      </View>
      <View style={{ height: 16 }} />
      {children}
    </View>
  );
}

function DetailRow({
  label,
  value,
  icon,
  isVertical = false,
  showDivider = true,
}: {
  label: string;
  value: string;
  icon?: string;
  isVertical?: boolean;
  showDivider?: boolean;
}) {
  const theme = useAppTheme();
  if (isVertical) {
    return (
      <View>
        <Text style={{ color: secondaryText(theme), fontSize: 13 }}>{label}</Text>
        <View style={{ height: 4 }} />
        <Text style={{ fontWeight: '700', fontSize: 15, color: theme.colorScheme.onSurface }}>{value}</Text>
      </View>
    );
  }

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {icon != null && (
          <>
            <Icon name={icon} size={16} color={Colors.grey500} />
            <View style={{ width: 12 }} />
          </>
        )}
        <Text style={{ color: secondaryText(theme), fontSize: 13 }}>{label}</Text>
        <View style={{ flex: 1, minWidth: 8 }} />
        <Text style={{ flexShrink: 1, textAlign: 'right', fontWeight: '700', fontSize: 14, color: theme.colorScheme.onSurface }}>
          {value}
        </Text>
      </View>
      {showDivider && (
        <>
          <View style={{ height: 12 }} />
          <View style={{ height: 1, backgroundColor: withAlpha(theme.dividerColor, 0.2) }} />
        </>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Address & location sheet
// ---------------------------------------------------------------------------

/// Map pin + address, like registration's location step. PATCH /profile
/// `location`: a live restaurant's move is held for admin review
/// (pendingLocation), so the card then shows the pending note.
function LocationEditSheet({ restaurant }: { restaurant: RestaurantModel }) {
  const ref = useProviderRef();
  const pop = useOverlayClose();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const mapRef = React.useRef<MapView>(null);
  const mountedRef = React.useRef(true);
  React.useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const startLat = restaurant.pendingLatitude ?? restaurant.latitude;
  const startLng = restaurant.pendingLongitude ?? restaurant.longitude;
  const [pin, setPin] = useState<LatLng | null>(
    startLat != null && startLng != null ? { latitude: startLat, longitude: startLng } : null,
  );
  const [fields, setFields] = useState({
    addressLine1: restaurant.addressLine1,
    addressLine2: restaurant.addressLine2,
    area: restaurant.area,
    city: restaurant.city,
    state: restaurant.state,
    pincode: restaurant.pincode,
    landmark: restaurant.landmark,
  });
  const set = (key: keyof typeof fields) => (v: string) => setFields((f) => ({ ...f, [key]: v }));
  const [isLocating, setIsLocating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const movePin = (p: LatLng) => {
    setPin(p);
    mapRef.current?.animateCamera({ center: p, zoom: 16 });
  };

  const onUseCurrentLocation = async () => {
    setIsLocating(true);
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('Location permission denied.');
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const p = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      if (!mountedRef.current) return;
      movePin(p);
      const [place] = await Location.reverseGeocodeAsync(p).catch(() => []);
      if (place != null && mountedRef.current) {
        setFields((f) => ({
          ...f,
          addressLine1: [place.street, place.district].filter(Boolean).join(', ') || f.addressLine1,
          area: place.district || f.area,
          city: place.city || f.city,
          state: place.region || f.state,
          pincode: place.postalCode || f.pincode,
        }));
      }
    } catch (e) {
      showSnackBar({ message: e instanceof Error ? e.message : 'Could not get your location.', backgroundColor: AppColors.error });
    } finally {
      if (mountedRef.current) setIsLocating(false);
    }
  };

  const save = async () => {
    const t = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.trim()])) as typeof fields;
    if (pin == null) {
      showSnackBar({ message: "Drop a pin on the map at the restaurant's location.", backgroundColor: AppColors.error });
      return;
    }
    if (t.addressLine1 === '' || t.city === '' || t.state === '' || !/^\d{6}$/.test(t.pincode)) {
      showSnackBar({ message: 'Fill address line 1, city, state and a 6-digit pincode.', backgroundColor: AppColors.error });
      return;
    }
    setIsSaving(true);
    try {
      await ref.read(restaurantProfileControllerProvider.notifier).updateProfile({
        location: {
          ...t,
          latitude: pin.latitude,
          longitude: pin.longitude,
          formattedAddress: [t.addressLine1, t.addressLine2, t.area, t.city, t.state, t.pincode].filter(Boolean).join(', '),
        },
      });
      // A live restaurant's move waits for review; GET /current carries the pending state.
      await ref.read(restaurantProfileControllerProvider.notifier).refreshSilently();
      if (mountedRef.current) {
        pop();
        showSnackBar({
          message:
            restaurant.latitude != null
              ? 'Location update sent. It goes live once Quick Spicy approves it.'
              : 'Location saved.',
        });
      }
    } catch (e) {
      if (mountedRef.current) showError(e);
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  };

  return (
    <View
      style={{
        backgroundColor: Colors.white,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingHorizontal: 20,
        paddingTop: 24,
        maxHeight: screenHeight - insets.top,
      }}
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontWeight: '700', fontSize: 18 }}>Edit address & location</Text>
          <Pressable onPress={() => pop()} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" />
          </Pressable>
        </View>
        <Text style={{ fontSize: 12, color: Colors.black54 }}>Drag the pin or tap the map to set the exact spot.</Text>
        <View style={{ height: 12 }} />
        <View style={{ height: 200, borderRadius: 16, overflow: 'hidden' }}>
          <MapView
            ref={mapRef}
            provider={PROVIDER_GOOGLE}
            style={{ flex: 1 }}
            initialCamera={{
              center: pin ?? { latitude: 20.5937, longitude: 78.9629 },
              zoom: pin != null ? 16 : 4,
              heading: 0,
              pitch: 0,
            }}
            onPress={(e) => movePin(e.nativeEvent.coordinate)}
            zoomControlEnabled={false}
          >
            {pin != null && <Marker coordinate={pin} draggable onDragEnd={(e) => movePin(e.nativeEvent.coordinate)} />}
          </MapView>
        </View>
        <View style={{ height: 12 }} />
        <Pressable
          disabled={isLocating}
          onPress={() => void onUseCurrentLocation()}
          style={{
            paddingVertical: 12,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: withAlpha(AppColors.primary, 0.4),
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isLocating ? (
            <ActivityIndicator size="small" color={AppColors.primary} />
          ) : (
            <Icon name="my_location" color={AppColors.primary} size={18} />
          )}
          <View style={{ width: 8 }} />
          <Text style={{ color: AppColors.primary, fontWeight: '500' }}>{isLocating ? 'Locating...' : 'Use current location'}</Text>
        </Pressable>
        <View style={{ height: 16 }} />
        <LabeledTextField label="Address line 1" required controller={fields.addressLine1} onChanged={set('addressLine1')} />
        <View style={{ height: 12 }} />
        <LabeledTextField label="Address line 2" controller={fields.addressLine2} onChanged={set('addressLine2')} />
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1 }}>
            <LabeledTextField label="Area" controller={fields.area} onChanged={set('area')} />
          </View>
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <LabeledTextField label="City" required controller={fields.city} onChanged={set('city')} />
          </View>
        </View>
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1 }}>
            <LabeledTextField label="State" required controller={fields.state} onChanged={set('state')} />
          </View>
          <View style={{ width: 12 }} />
          <View style={{ flex: 1 }}>
            <LabeledTextField
              label="Pincode"
              required
              keyboardType="number-pad"
              inputFormatters={[(v) => v.replace(/[^0-9]/g, '').slice(0, 6)]}
              controller={fields.pincode}
              onChanged={set('pincode')}
            />
          </View>
        </View>
        <View style={{ height: 12 }} />
        <LabeledTextField label="Landmark" controller={fields.landmark} onChanged={set('landmark')} />
        <View style={{ height: 24 }} />
        <Pressable
          disabled={isSaving}
          onPress={() => void save()}
          style={{
            height: 52,
            borderRadius: 14,
            backgroundColor: isSaving ? withAlpha(Colors.black, 0.12) : AppColors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isSaving ? (
            <ActivityIndicator size={20} color={Colors.white} />
          ) : (
            <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 16 }}>Send for approval</Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Compliance sheet
// ---------------------------------------------------------------------------

/// Compliance is richer than a plain text-field sheet (GST toggle + document
/// images), so it gets its own small form instead of `edit_field_sheet`.
function ComplianceEditSheet({ restaurant }: { restaurant: RestaurantModel }) {
  const ref = useProviderRef();
  const pop = useOverlayClose();
  const insets = useSafeAreaInsets();
  const [panNumber, setPanNumber] = useState(restaurant.panNumber);
  const [nameOnPan, setNameOnPan] = useState(restaurant.nameOnPan);
  const [gstNumber, setGstNumber] = useState(restaurant.gstNumber);
  const [fssaiNumber, setFssaiNumber] = useState(restaurant.fssaiNumber);
  // "YYYY-MM-DD"; the server may send a full ISO date-time.
  const [fssaiExpiry, setFssaiExpiry] = useState(restaurant.fssaiExpiry.slice(0, 10));
  const [gstRegistered, setGstRegistered] = useState(restaurant.gstRegistered);
  const [panImage, setPanImage] = useState<XFile | null>(null);
  const [gstImage, setGstImage] = useState<XFile | null>(null);
  const [fssaiImage, setFssaiImage] = useState<XFile | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const mountedRef = React.useRef(true);
  React.useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const save = async () => {
    setIsSaving(true);
    try {
      const repository = ref.read(restaurantRepositoryProvider);
      const patch: Record<string, any> = {
        panNumber: panNumber.trim(),
        nameOnPan: nameOnPan.trim(),
        gstRegistered,
        gstNumber: gstNumber.trim(),
        fssaiNumber: fssaiNumber.trim(),
      };
      if (fssaiExpiry !== restaurant.fssaiExpiry.slice(0, 10)) patch['fssaiExpiry'] = fssaiExpiry;
      if (panImage != null) patch['panImage'] = await repository.uploadAttachment(panImage, { folder: 'pan' });
      if (gstImage != null) patch['gstImage'] = await repository.uploadAttachment(gstImage, { folder: 'gst' });
      if (fssaiImage != null) patch['fssaiImage'] = await repository.uploadAttachment(fssaiImage, { folder: 'fssai' });

      const held = await ref.read(restaurantProfileControllerProvider.notifier).updateProfile(patch);
      if (mountedRef.current) {
        pop();
        showSnackBar({
          message: held ? 'Sent for approval. Changes go live once Quick Spicy approves them.' : 'Compliance details saved.',
        });
      }
    } catch (e) {
      const message = e instanceof ApiException ? e.message : 'Something went wrong. Please try again.';
      if (mountedRef.current) {
        showSnackBar({ message, backgroundColor: AppColors.error });
      }
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  };

  // Same calendar as registration: today or later only.
  const pickFssaiExpiry = async () => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [y, m, d] = fssaiExpiry.split('-').map(Number);
    const current = y && m && d ? new Date(y, m - 1, d) : null;
    const picked = await showDialog<Date>({
      useDefaultContainer: false,
      builder: (close) => (
        <DatePickerDialog
          initialDate={current != null && current >= today ? current : today}
          firstDate={today}
          lastDate={new Date(now.getFullYear() + 10, 0, 1)}
          close={close}
        />
      ),
    });
    if (picked == null || !mountedRef.current) return;
    setFssaiExpiry(
      `${picked.getFullYear()}-${String(picked.getMonth() + 1).padStart(2, '0')}-${String(picked.getDate()).padStart(2, '0')}`,
    );
  };

  const pickInto = (set: (f: XFile) => void) => async () => {
    const file = await pickImageWithSourceSheet();
    if (file != null) set(file);
  };

  return (
    <View
      style={{
        backgroundColor: Colors.white,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingHorizontal: 20,
        paddingTop: 24,
      }}
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontWeight: '700', fontSize: 18 }}>Edit compliance details</Text>
          <Pressable
            onPress={() => pop()}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="close" />
          </Pressable>
        </View>
        <View style={{ height: 8 }} />
        <LabeledTextField label="PAN number" controller={panNumber} onChanged={setPanNumber} />
        <View style={{ height: 16 }} />
        <LabeledTextField label="Name on PAN" controller={nameOnPan} onChanged={setNameOnPan} />
        <View style={{ height: 16 }} />
        <ImagePickerTile
          label="PAN card image"
          image={panImage}
          height={100}
          onPick={pickInto(setPanImage)}
          onRemove={() => setPanImage(null)}
        />
        <View style={{ height: 20 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: '700' }}>Registered for GST?</Text>
          </View>
          <Switch
            value={gstRegistered}
            thumbColor={gstRegistered ? AppColors.primary : undefined}
            trackColor={{ true: withAlpha(AppColors.primary, 0.5) }}
            onValueChange={setGstRegistered}
          />
        </View>
        {gstRegistered && (
          <>
            <View style={{ height: 12 }} />
            <LabeledTextField label="GST number" controller={gstNumber} onChanged={setGstNumber} />
            <View style={{ height: 16 }} />
            <ImagePickerTile
              label="GST certificate image"
              image={gstImage}
              height={100}
              onPick={pickInto(setGstImage)}
              onRemove={() => setGstImage(null)}
            />
          </>
        )}
        <View style={{ height: 20 }} />
        <LabeledTextField label="FSSAI number" controller={fssaiNumber} onChanged={setFssaiNumber} keyboardType="number-pad" />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="FSSAI expiry date"
          controller={fssaiExpiry}
          readOnly
          hint="Select expiry date"
          onTap={() => void pickFssaiExpiry()}
          suffixIcon={<Icon name="calendar_today_outlined" size={18} color={Colors.black54} />}
        />
        <View style={{ height: 16 }} />
        <ImagePickerTile
          label="FSSAI license image"
          image={fssaiImage}
          height={100}
          onPick={pickInto(setFssaiImage)}
          onRemove={() => setFssaiImage(null)}
        />
        <View style={{ height: 28 }} />
        <Pressable
          disabled={isSaving}
          onPress={save}
          style={{
            height: 52,
            borderRadius: 14,
            backgroundColor: isSaving ? withAlpha(Colors.black, 0.12) : AppColors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isSaving ? (
            <ActivityIndicator size={20} color={Colors.white} />
          ) : (
            <Text style={{ color: Colors.white, fontWeight: '700', fontSize: 16 }}>Save</Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}
