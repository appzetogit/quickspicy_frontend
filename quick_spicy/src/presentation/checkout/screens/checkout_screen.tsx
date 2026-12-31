import { rupees } from '../../../core/utils/money';
import React, { useEffect, useRef, useState } from 'react';
import { serviceStatusProvider, servicePausedText } from '../../common_widgets/service_paused_banner';
import {
  ActivityIndicator,
  Image as RNImage,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
} from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Line } from 'react-native-svg';

import { restaurantByIdProvider } from '../../../di/catalog_providers';
import { AppAnalytics } from '../../../platform/analytics/app_analytics';
import { exploringHereProvider } from '../../home/viewmodels/user_location_provider';
import { Haptics } from '../../../core/utils/haptics';
import { AppColors, Colors, usePalette, withAlpha } from '../../branding/app_colors';
import { useAppTheme } from '../../branding/app_theme';
import { CouponSheet } from '../../cart/widgets/coupon_sheet';
import { AppSnackbar } from '../../common_widgets/app_snackbar';
import type { TipConfig } from '../../../data/models/tip_config';
import type { AddressModel } from '../../../data/models/address_model';
import { OrderPricing, type PriceChange } from '../../../data/models/order_pricing';
import { FeeInfoSheet } from '../widgets/fee_info_sheet';
import { addressViewModelProvider } from '../../address/viewmodels/address_viewmodel';
import { AddressPickerSheet } from '../../address/widgets/address_picker_sheet';
import { authViewModelProvider } from '../../auth/viewmodels/auth_viewmodel';
import type { RestaurantModel } from '../../../data/models/restaurant_model';
import { cartViewModelProvider } from '../../cart/viewmodels/cart_viewmodel';
import { CartAddonLines } from '../../cart/widgets/cart_addon_lines';
import { homeViewModelProvider } from '../../home/viewmodels/home_viewmodel';
import { RouteNames } from '../../navigation/route_names';
import {
  checkoutViewModelProvider,
  codMaxOrderValueProvider,
  tipConfigProvider,
  type CheckoutState,
  type Recipient,
} from '../viewmodels/checkout_viewmodel';
import { AsyncData, Provider, useProviderRef, useWatch, type AsyncValue } from '../../../core/state/riverpod';
import { buildLocation, router } from '../../../ui/router';
import { showDialog, showModalBottomSheet, useOverlayClose } from '../../../ui/overlay';
import { Text, TextInput } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';

const IMG: Record<string, ImageSourcePropType> = {
  ic_visa: require('../../../../assets/images/ic_visa.png'),
  ic_mastercard: require('../../../../assets/images/ic_mastercard.png'),
  ic_rupay: require('../../../../assets/images/ic_rupay.png'),
  ic_sbi: require('../../../../assets/images/ic_sbi.png'),
  ic_hdfc: require('../../../../assets/images/ic_hdfc.png'),
  ic_icici: require('../../../../assets/images/ic_icici.png'),
  ic_phonepe: require('../../../../assets/images/ic_phonepe.png'),
  ic_upi: require('../../../../assets/images/ic_upi.png'),
  logo: require('../../../../assets/images/logo_small.webp'),
};

/** "Prices have changed": each dish old -> new, and the total to be paid. */
function PriceChangeDialog({ changes, total, close }: { changes: PriceChange[]; total: number; close: (ok?: boolean) => void }) {
  const theme = useAppTheme();
  const ink = theme.isDark ? Colors.white : AppColors.textPrimaryLight;
  const muted = theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  return (
    <View>
      <Text style={{ fontSize: 18, fontWeight: '700', color: ink }}>Prices have changed</Text>
      <View style={{ height: 10 }} />
      {changes.map((c, i) => (
        <View key={i} style={{ flexDirection: 'row', marginBottom: 6 }}>
          <Text style={{ flex: 1, fontSize: 14, color: ink }}>{c.name}</Text>
          <Text style={{ fontSize: 14, color: muted, textDecorationLine: 'line-through', marginLeft: 8 }}>{rupees(c.previousPrice)}</Text>
          <Text style={{ fontSize: 14, fontWeight: '700', color: ink, marginLeft: 6 }}>{rupees(c.price)}</Text>
        </View>
      ))}
      <View style={{ height: 6 }} />
      <Text style={{ fontSize: 14, fontWeight: '700', color: ink }}>{`You will pay ${rupees(total)}`}</Text>
      <View style={{ height: 18 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', columnGap: 8 }}>
        <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: muted }}>Review order</Text>
        </Pressable>
        <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: AppColors.primary }}>Continue</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Stand-in for "don't watch restaurantByIdProvider" (Flutter only watched it on a miss). */
const noRestaurantProvider = Provider<AsyncValue<RestaurantModel | null>>(() => new AsyncData(null));

function useRestaurantFor(restaurantId: string | null): RestaurantModel | null {
  const nearbyAsync = useWatch(homeViewModelProvider.select((s) => s.nearbyRestaurants));
  const nearby: RestaurantModel[] = nearbyAsync.value ?? [];
  const valid = restaurantId != null && restaurantId.length > 0;
  const hit = valid ? (nearby.find((r) => r.id === restaurantId) ?? null) : null;
  // Not on Home (opened from search, or the address changed): ask the
  // server, so the time shown is still the restaurant's own.
  const fetched = useWatch(valid && hit == null ? restaurantByIdProvider(restaurantId!) : noRestaurantProvider);
  if (!valid) return null;
  return hit ?? fetched.value ?? null;
}

/** Image.asset(path, height: h) — width follows the asset's aspect ratio. */
function AssetImage({ source, height, width }: { source: ImageSourcePropType; height?: number; width?: number }) {
  const meta = RNImage.resolveAssetSource(source);
  const ratio = meta && meta.height ? meta.width / meta.height : 1;
  const style = width != null && height != null ? { width, height } : { height: height!, width: height! * ratio };
  return <Image source={source} style={style} contentFit="contain" />;
}

export function CheckoutScreen() {
  const theme = useAppTheme();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();
  const isDark = theme.isDark;

  const [selectedPaymentMethodIndex, setSelectedPaymentMethodIndex] = useState(0); // 0: UPI, 1: Card, 2: NetBanking, 3: Minto Wallet, 4: COD, 5: Pay Later
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);

  /// For the kitchen ("less spicy") and for the rider ("ring the bell").
  /// Both go with the order; the restaurant and rider apps show them.
  const [restaurantNote, setRestaurantNote] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');

  /// Collapsed by default too — the header's chevron opens the bill breakdown.
  const [showBillBreakdown, setShowBillBreakdown] = useState(false);

  /// Lets "View Details" in the bottom bar reveal the bill it refers to.
  const scrollRef = useRef<ScrollView>(null);
  const viewportHeight = useRef(0);
  const orderSummaryLayout = useRef({ y: 0, height: 0 });
  const revealPending = useRef(false);

  /// "Ordering for someone else": who receives it, if not the customer.
  const [forSomeoneElse, setForSomeoneElse] = useState(false);

  /// Where that order goes. Kept apart from the customer's own selected
  /// address, which picking or adding this must never change.
  const [theirAddress, setTheirAddressState] = useState<AddressModel | null>(null);

  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');

  const [refreshing, setRefreshing] = useState(false);

  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const checkout = useWatch(checkoutViewModelProvider);
  const cart = useWatch(cartViewModelProvider);
  const addresses = useWatch(addressViewModelProvider);
  const restaurant = useRestaurantFor(cart.restaurantId);
  const tipConfigAsync = useWatch(tipConfigProvider);
  /// COD cut-off set by the admin (null: none).
  const codLimit: number | null = useWatch(codMaxOrderValueProvider).value ?? null;

  useEffect(() => {
    void AppAnalytics.beginCheckout(ref.read(cartViewModelProvider).subtotal);
    // The bill's address override outlives this screen; a previous visit's
    // "someone else" address must not price this one.
    void Promise.resolve().then(() => {
      const notifier = ref.read(checkoutViewModelProvider.notifier);
      if (ref.read(checkoutViewModelProvider).addressId != null) {
        void notifier.setAddress(null); // re-prices the bill too
      } else {
        // The checkout state outlives this screen, so reopening it showed the
        // last bill until the cart changed. Price it fresh on every visit.
        void notifier.recalculate();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /// Pull-to-refresh: fresh tip settings and a freshly priced bill.
  const refreshBill = async () => {
    ref.invalidate(tipConfigProvider);
    await ref.read(checkoutViewModelProvider.notifier).recalculate();
  };

  const defaultAddress = (): AddressModel | null => {
    for (const a of addresses) {
      if (a.isDefault) return a;
    }
    return addresses.length > 0 ? addresses[addresses.length - 1] : null;
  };

  /// The address this order is delivered to and priced on.
  const deliveryAddress = (): AddressModel | null =>
    forSomeoneElse && theirAddress != null ? theirAddress : defaultAddress();

  /// The person saved with [address], when it is not the customer.
  const savedReceiver = (address: AddressModel | null): Recipient | null => {
    const user = ref.read(authViewModelProvider).value;
    return address?.receiver({ name: user?.displayName, phone: user?.phone }) ?? null;
  };

  const setTheirAddress = (address: AddressModel) => {
    setTheirAddressState(address);
    const saved = savedReceiver(address);
    if (saved != null) {
      setRecipientName(saved.name);
      setRecipientPhone(saved.phone);
    }
    // Price the bill on their address: the delivery fee depends on distance.
    void ref.read(checkoutViewModelProvider.notifier).setAddress(address.id);
  };

  const toast = (message: string) => {
    if (!mountedRef.current) return;
    AppSnackbar.show(message);
  };

  /// A new address for the receiver — saved, but not made the customer's own.
  const addTheirAddress = async () => {
    const added = (await router.push(RouteNames.addAddress, true)) as AddressModel | null | undefined;
    if (added != null && mountedRef.current) setTheirAddress(added);
  };

  /// Their address from the saved ones, without changing the customer's own.
  const chooseTheirAddress = async () => {
    const saved = ref.read(addressViewModelProvider);
    if (saved.length === 0) return addTheirAddress();
    const picked = await showModalBottomSheet<AddressModel>({
      backgroundColor: palette.bg(Colors.white),
      isScrollControlled: true,
      borderRadius: 24,
      builder: (close) => (
        <ReceiverAddressSheet
          saved={saved}
          selectedId={theirAddress?.id ?? null}
          onPick={(a) => close(a)}
          onAddNew={() => {
            close();
            void addTheirAddress();
          }}
        />
      ),
    });
    if (picked != null && mountedRef.current) setTheirAddress(picked);
  };

  /// The receiver, or null when ordering for yourself. Shows what is missing
  /// and returns null with [valid] false when the details are incomplete.
  const recipient = (): { who: Recipient | null; valid: boolean } => {
    // The office's own name and number, say, go to the rider with the order.
    if (!forSomeoneElse) return { who: savedReceiver(defaultAddress()), valid: true };
    if (theirAddress == null) {
      toast("Choose or add the receiver's address.");
      return { who: null, valid: false };
    }
    const name = recipientName.trim();
    const phone = recipientPhone.replace(/\D/g, '');
    if (name.length === 0) {
      toast("Enter the receiver's name.");
      return { who: null, valid: false };
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      toast("Enter the receiver's 10-digit mobile number.");
      return { who: null, valid: false };
    }
    return { who: { name, phone }, valid: true };
  };

  const scrollSummaryIntoView = () => {
    revealPending.current = false;
    const { y, height } = orderSummaryLayout.current;
    // Scrollable.ensureVisible(alignment: 0.05)
    const target = Math.max(0, y - 0.05 * (viewportHeight.current - height));
    scrollRef.current?.scrollTo({ y: target, animated: true });
  };

  /// Opens the breakdown and scrolls it into view.
  ///
  /// The label sat there as plain text before, so tapping the one control that
  /// promises to explain the total did nothing at all.
  const revealBillDetails = () => {
    Haptics.light();
    revealPending.current = true;
    setShowBillBreakdown(true);
    // Already open (no relayout coming): scroll on the next frame.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (revealPending.current && mountedRef.current) scrollSummaryIntoView();
      }),
    );
  };

  /// COD only below the admin's limit; the bill total is the server's own.
  const codAllowed = (() => {
    const limit = codLimit;
    const total = checkout.pricing?.total;
    return limit == null || total == null || total < limit;
  })();

  /// What the server accepts for this cart (zone switches, COD eligibility).
  const availability = checkout.calculation?.paymentAvailability ?? null;
  const onlineOk = availability?.onlineAvailable ?? true;
  const codOk = codAllowed && (availability?.codAvailable ?? true);
  const walletOk = availability?.walletAvailable ?? true;
  const walletBalance = checkout.calculation?.walletBalance ?? null;
  const isOnlineIndex = (i: number) => i === 0 || i === 1 || i === 2;

  // A method that became unavailable (zone switch, bigger bill) never stays picked.
  useEffect(() => {
    if (isOnlineIndex(selectedPaymentMethodIndex) && !onlineOk) setSelectedPaymentMethodIndex(codOk ? 4 : 3);
    else if (selectedPaymentMethodIndex === 4 && !codOk) setSelectedPaymentMethodIndex(onlineOk ? 0 : 3);
    else if (selectedPaymentMethodIndex === 3 && !walletOk && (onlineOk || codOk)) setSelectedPaymentMethodIndex(onlineOk ? 0 : 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineOk, codOk, walletOk]);

  /// Maps UI payment selection to backend enum (razorpay | wallet | cash)
  const paymentMethod = selectedPaymentMethodIndex === 3 ? 'wallet' : selectedPaymentMethodIndex === 4 ? 'cash' : 'razorpay';

  /// Which section Razorpay's sheet opens on, so picking Card here does not
  /// land the customer on UPI again.
  const gatewayMethod: string | null =
    ({ 0: 'upi', 1: 'card', 2: 'netbanking' } as Record<number, string>)[selectedPaymentMethodIndex] ??
    null;

  const placingRef = useRef(false);
  const placeOrder = async () => {
    Haptics.medium();

    // Explored by "current location": the order still needs a real address,
    // picked or filled in now, before it can be placed. The address form
    // opens filled at the phone's position; saving it ends exploring and
    // makes it the address.
    // With saved addresses, offer those first: going straight to a new-address
    // form made a customer with a saved home type it in again.
    if (ref.read(exploringHereProvider)) {
      toast('Confirm your delivery address to place the order.');
      if (ref.read(addressViewModelProvider).length > 0) await AddressPickerSheet.show();
      else await router.push(RouteNames.addAddress, 'current');
      return;
    }

    // Several checks below wait before the button shows it is busy, and a
    // second tap in that gap sent the order twice.
    if (placingRef.current) return;
    placingRef.current = true;
    try {
      await submitOrder();
    } finally {
      placingRef.current = false;
    }
  };

  const submitOrder = async () => {

    // Admin paused ordering here: say why instead of a refused order.
    const service = await ref.read(serviceStatusProvider.future).catch(() => null);
    if (service?.paused) {
      toast(servicePausedText(service));
      return;
    }
    if (availability?.noneAvailable) {
      toast(availability.noneMessage || 'No payment method is available for this order right now.');
      return;
    }
    // COD picked, then the bill grew past the limit (more items, a tip).
    if (selectedPaymentMethodIndex === 4 && !codOk) {
      setSelectedPaymentMethodIndex(onlineOk ? 0 : 3);
      toast(availability?.codMessage || 'Cash on Delivery is not available for this order. Please choose another payment method.');
      return;
    }
    if (isOnlineIndex(selectedPaymentMethodIndex) && !onlineOk) {
      setSelectedPaymentMethodIndex(codOk ? 4 : 3);
      toast(availability?.onlineMessage || 'Online payment is not available right now. Please choose another payment method.');
      return;
    }

    if (selectedPaymentMethodIndex === 3 && !walletOk) {
      if (onlineOk || codOk) setSelectedPaymentMethodIndex(onlineOk ? 0 : 4);
      toast(availability?.walletMessage || 'Wallet payment is not available at the moment.');
      return;
    }

    const currentCart = ref.read(cartViewModelProvider);
    if (currentCart.items.length === 0) {
      toast('Your cart is empty.');
      return;
    }

    // Checked before submitting, not after. The user was read here but never
    // tested, so a signed-out customer's order was sent anyway and came back
    // as a raw 401 they could do nothing with.
    if (ref.read(authViewModelProvider).value == null) {
      toast('Please sign in to place your order.');
      void router.push(buildLocation(RouteNames.login, { from: RouteNames.checkout }));
      return;
    }

    const address = deliveryAddress();
    if (address == null) {
      toast('Add a delivery address to continue.');
      if (mountedRef.current) void router.push(RouteNames.addAddress);
      return;
    }

    const user = ref.read(authViewModelProvider).value;
    const r = recipient();
    if (!r.valid) return;

    // A menu price moved since the dish went into the cart. The order is held
    // until the customer agrees to the new one; nothing asked them before, so
    // the order could never be placed.
    const quoted = ref.read(checkoutViewModelProvider);
    if (quoted.needsPriceConfirmation && quoted.calculation != null) {
      const { priceChanges, pricing } = quoted.calculation;
      const ok = await showDialog<boolean>({
        builder: (close) => <PriceChangeDialog changes={priceChanges} total={pricing.total} close={close} />,
      });
      if (ok !== true || !mountedRef.current) return;
      // The bill moved again while the dialog was open: show the new one first.
      if (ref.read(checkoutViewModelProvider).calculation !== quoted.calculation) return;
      await ref.read(checkoutViewModelProvider.notifier).acceptPriceChanges();
    }

    setIsPlacingOrder(true);
    try {
      const result = await ref.read(checkoutViewModelProvider.notifier).payAndPlaceOrder({
        address: address.toOrderPayload({
          customerName: r.who?.name ?? user?.displayName ?? null,
          phone: r.who?.phone ?? null,
        }),
        restaurantName: '',
        paymentMethod,
        gatewayMethod,
        recipient: r.who,
        note: restaurantNote.length === 0 ? null : restaurantNote,
        deliveryInstructions: deliveryInstructions.length === 0 ? null : deliveryInstructions,
      });

      if (!mountedRef.current) return;
      toast(result.message);

      if (result.isPlaced && (result.orderId ?? '').length > 0) {
        void AppAnalytics.purchase({
          orderId: result.orderId!,
          value: ref.read(checkoutViewModelProvider).pricing?.total ?? currentCart.subtotal,
          paymentMethod,
        });
        // Straight to live tracking: it carries the details, bill and cancel too.
        void router.push(`/orders/track/${result.orderId}?isNewOrder=true`);
      }
    } finally {
      if (mountedRef.current) setIsPlacingOrder(false);
    }
  };

  /// A note sheet: Clear empties it, Save keeps it. Undefined when dismissed.
  const editNote = ({
    title,
    hint,
    footer,
    initial,
  }: {
    title: string;
    hint: string;
    footer: string;
    initial: string;
  }) => {
    return showModalBottomSheet<string>({
      isScrollControlled: true,
      backgroundColor: palette.bg(Colors.white),
      borderRadius: 24,
      builder: () => <NoteSheet title={title} hint={hint} footer={footer} initial={initial} />,
    });
  };

  const noteCard = ({
    icon,
    emptyTitle,
    filledTitle,
    note,
    hint,
    footer,
    onSaved,
  }: {
    icon: string;
    emptyTitle: string;
    filledTitle: string;
    note: string;
    hint: string;
    footer: string;
    onSaved: (text: string) => void;
  }) => {
    const has = note.length > 0;
    return (
      <Pressable
        style={{ borderRadius: 16 }}
        onPress={async () => {
          Haptics.light();
          const text = await editNote({ title: emptyTitle, hint, footer, initial: note });
          if (text != null && mountedRef.current) onSaved(text);
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 14,
            paddingVertical: 14,
            backgroundColor: isDark ? AppColors.surfaceDark : palette.bg(Colors.white),
            borderRadius: 16,
            borderWidth: 1,
            borderColor: palette.line('#E2E8F0'),
          }}
        >
          <Icon name={icon} size={20} color={AppColors.primary} />
          <View style={{ width: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13.5, fontWeight: '800', color: palette.fg('#0F172A') }}>
              {has ? filledTitle : emptyTitle}
            </Text>
            {has && (
              <>
                <View style={{ height: 3 }} />
                <Text numberOfLines={2} style={{ fontSize: 12, color: palette.fg('#64748B') }}>
                  {note}
                </Text>
              </>
            )}
          </View>
          <Icon name={has ? 'edit_outlined' : 'add_rounded'} size={18} color={AppColors.primary} />
        </View>
      </Pressable>
    );
  };

  /// "Add a note for the restaurant": one tappable row, showing the note once written.
  const restaurantNoteCard = noteCard({
    icon: 'sticky_note_2_outlined',
    emptyTitle: 'Add a note for the restaurant',
    filledTitle: 'Note for the restaurant',
    note: restaurantNote,
    hint: 'e.g. Less spicy, no onion',
    footer:
      "The restaurant will try its best to follow your note. Refunds or cancellations related to it won't be possible.",
    onSaved: (text) => setRestaurantNote(text),
  });

  /// The same for the rider; only the delivery partner sees it.
  const deliveryNoteCard = noteCard({
    icon: 'delivery_dining_outlined',
    emptyTitle: 'Add a note for the delivery partner',
    filledTitle: 'Note for the delivery partner',
    note: deliveryInstructions,
    hint: 'e.g. Ring the bell, leave at the door',
    footer: 'Shown to your delivery partner only.',
    onSaved: (text) => setDeliveryInstructions(text),
  });

  const ink = isDark ? Colors.white : palette.fg('#0F172A');
  const muted = isDark ? palette.fg('#94A3B8') : palette.fg('#64748B');
  const cardStyle = {
    backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg(Colors.white),
    borderRadius: 16,
    borderWidth: 1,
    borderColor: isDark ? palette.line('#334155') : palette.line('#E2E8F0'),
    ...(isDark
      ? {}
      : {
          shadowColor: '#000',
          shadowOpacity: 0.03,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 2 },
          elevation: 4,
        }),
  } as const;

  // ---------------------------------------------------------------------------
  // 1. Top Header Row
  // ---------------------------------------------------------------------------
  const topHeader = (
    <View style={{ paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center' }}>
      {/* Circular Cyan Back Button */}
      <Pressable
        onPress={() => {
          Haptics.light();
          if (router.canPop()) {
            router.pop();
          } else {
            router.go(RouteNames.home);
          }
        }}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg('#F7EBE6'),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="arrow_back_rounded" color={AppColors.primary} size={20} />
        </View>
      </Pressable>
      <View style={{ width: 14 }} />
      <View>
        <Text style={{ fontSize: 20, fontWeight: '900', color: ink, letterSpacing: -0.4 }}>Checkout</Text>
        <View style={{ height: 2 }} />
        <Text style={{ fontSize: 12, color: muted, fontWeight: '500' }}>Review your order and place it</Text>
      </View>
    </View>
  );

  // ---------------------------------------------------------------------------
  // "Ordering for someone else?" — a switch that opens the receiver's name and
  // number. The restaurant and rider see and call that person.
  // ---------------------------------------------------------------------------
  const recipientBorder = isDark ? '#334155' : '#E2E8F0';

  /// Where the order for someone else goes — usually their place, not the
  /// customer's. The bill and the order use it; the customer's own selected
  /// address is left as it was.
  const recipientAddress = (() => {
    const text = theirAddress?.fullAddress ?? '';
    const addrInk = isDark ? Colors.white : '#0F172A';
    return (
      <View>
        <Text style={{ fontSize: 14, fontWeight: '700', color: addrInk }}>Their delivery address</Text>
        <View style={{ height: 8 }} />

        {/* Address info box */}
        <View
          style={{
            alignSelf: 'stretch',
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 14,
            paddingVertical: 12,
            backgroundColor:
              text.length === 0
                ? isDark
                  ? '#3F1D1D'
                  : '#FEE2E2'
                : isDark
                  ? AppColors.primaryTintDark
                  : '#F7EBE6',
            borderRadius: 14,
          }}
        >
          <Icon name="location_on" size={20} color={text.length === 0 ? palette.fg('#EF4444') : AppColors.primary} />
          <View style={{ width: 8 }} />
          <View style={{ flex: 1 }}>
            <Text
              style={{
                fontSize: 13.5,
                color: text.length === 0 ? palette.fg('#EF4444') : addrInk,
                fontWeight: '600',
              }}
            >
              {text.length === 0 ? 'No address selected yet' : text}
            </Text>
          </View>
        </View>
        <View style={{ height: 14 }} />

        {/* Action Buttons Row */}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            style={{ flex: 1 }}
            onPress={() => {
              Haptics.light();
              void chooseTheirAddress();
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: 12,
                borderRadius: 12,
                borderWidth: 1.5,
                borderColor: AppColors.primary,
              }}
            >
              <Icon name="bookmark_border_rounded" size={19} color={AppColors.primary} />
              <View style={{ width: 6 }} />
              <Text style={{ fontWeight: '700', fontSize: 13.5, letterSpacing: 0.5, color: AppColors.primary }}>
                Choose saved
              </Text>
            </View>
          </Pressable>
          <View style={{ width: 10 }} />
          <Pressable
            style={{ flex: 1 }}
            onPress={() => {
              Haptics.light();
              void addTheirAddress();
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                // ElevatedButton theme minimumSize: (∞, 56).
                minHeight: 56,
                paddingVertical: 12,
                borderRadius: 12,
                backgroundColor: AppColors.primary,
              }}
            >
              <Icon name="add_location_alt_rounded" size={19} color={Colors.white} />
              <View style={{ width: 6 }} />
              <Text style={{ fontWeight: '700', fontSize: 13.5, letterSpacing: 0.5, color: Colors.white }}>
                Add new address
              </Text>
            </View>
          </Pressable>
        </View>
      </View>
    );
  })();

  const recipientCard = (
    <View
      style={{
        backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg(Colors.white),
        borderRadius: 20,
        borderWidth: 1,
        borderColor: recipientBorder,
        shadowColor: '#000',
        shadowOpacity: isDark ? 0.2 : 0.03,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 4 },
        elevation: 5,
        padding: 16,
      }}
    >
      {/* Header Row with Gift Icon, Title, Subtitle, and Switch */}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: isDark ? palette.bg('#3E1F13') : palette.bg('#F7EBE6'),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="card_giftcard_rounded" color={AppColors.primary} size={22} />
        </View>
        <View style={{ width: 12 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15.5, fontWeight: '700', color: ink }}>Ordering for someone else?</Text>
          <View style={{ height: 2 }} />
          <Text style={{ fontSize: 12.5, color: muted, fontWeight: '400' }}>The rider will call them to deliver</Text>
        </View>
        <View style={{ transform: [{ scale: 0.9 }] }}>
          <Switch
            value={forSomeoneElse}
            thumbColor={Colors.white}
            ios_backgroundColor={isDark ? '#334155' : '#E2E8F0'}
            trackColor={{ false: isDark ? '#334155' : '#E2E8F0', true: AppColors.primary }}
            onValueChange={(on) => {
              Haptics.light();
              setForSomeoneElse(on);
              void ref.read(checkoutViewModelProvider.notifier).setAddress(on ? (theirAddress?.id ?? null) : null);
            }}
          />
        </View>
      </View>

      {forSomeoneElse && (
        <>
          <View style={{ height: 14 }} />

          {/* Promotional Banner with Call Icon & 3D Gift Box */}
          <View
            style={{
              backgroundColor: isDark ? palette.bg('#382017') : palette.bg('#F7EEEB'),
              borderRadius: 16,
            }}
          >
            <View
              style={{
                paddingLeft: 12,
                paddingTop: 10,
                paddingRight: 76,
                paddingBottom: 10,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: isDark ? palette.bg('#0F172A') : palette.bg(Colors.white),
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="call_outlined" color={isDark ? Colors.white : palette.fg('#661D00')} size={18} />
              </View>
              <View style={{ width: 10 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: isDark ? Colors.white : palette.fg('#561800') }}>
                  We'll share the order details
                </Text>
                <View style={{ height: 2 }} />
                <Text
                  style={{
                    fontSize: 11,
                    color: isDark ? palette.fg('#CBD5E1') : palette.fg('#475569'),
                    lineHeight: 11 * 1.25,
                  }}
                >
                  The delivery partner will contact them directly.
                </Text>
              </View>
            </View>
            <View
              pointerEvents="none"
              style={{ position: 'absolute', right: 12, top: 0, bottom: 0, justifyContent: 'center' }}
            >
              <Icon name="card_giftcard" color={AppColors.primary} size={44} />
            </View>
          </View>

          <View style={{ height: 14 }} />

          {/* Receiver Name Field */}
          <RecipientField
            value={recipientName}
            onChangeText={setRecipientName}
            hint="Receiver's name"
            icon="person_outline_rounded"
            isDark={isDark}
            border={recipientBorder}
            autoCapitalize="words"
            returnKeyType="next"
          />

          <View style={{ height: 10 }} />

          {/* Receiver Phone Field */}
          <RecipientField
            value={recipientPhone}
            onChangeText={(t) => setRecipientPhone(t.replace(/\D/g, ''))}
            hint="Receiver's mobile number"
            icon="phone_outlined"
            isDark={isDark}
            border={recipientBorder}
            keyboardType="phone-pad"
            maxLength={10}
          />

          <View style={{ height: 16 }} />

          {/* Delivery Address section */}
          {recipientAddress}
        </>
      )}
    </View>
  );

  // ---------------------------------------------------------------------------
  // 2. Delivery Address Card
  // ---------------------------------------------------------------------------
  const deliveryAddressCard = (() => {
    const address = deliveryAddress();
    const receiver = forSomeoneElse ? null : savedReceiver(address);
    const distanceKm = checkout.pricing?.roadDistanceKm ?? null;
    const eta = restaurant?.deliveryTime ?? '';

    // No invented address. These fell back to "Home" and to a literal street
    // address in Thane, so a customer with nothing saved was shown a real-
    // looking address they had never entered — and could order to it.
    const hasAddress = (address?.fullAddress.length ?? 0) > 0;

    // The address's own name ("Test Home"), as the cart shows it; the type
    // read "Other" for the same address.
    const addressLabel =
      (address?.title.length ?? 0) > 0
        ? address!.title
        : (address?.type.length ?? 0) > 0
        ? address!.type[0].toUpperCase() + address!.type.substring(1).toLowerCase()
        : 'Delivery address';

    const fullAddressStr = hasAddress ? address!.fullAddress : 'Add a delivery address to continue';

    return (
      <View style={[cardStyle, { padding: 16 }]}>
        {/* Header Row */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 36,
                height: 36,
                backgroundColor: isDark ? withAlpha(AppColors.primary, 0.2) : '#F7EBE6',
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="location_on_rounded" color={AppColors.primary} size={20} />
            </View>
            <View style={{ width: 10 }} />
            <Text style={{ fontSize: 16, fontWeight: '900', color: ink }}>Delivery Address</Text>
          </View>
          <Pressable
            onPress={() => {
              Haptics.light();
              // Pick from saved addresses. This used to jump straight to "add
              // new", so changing to an address you already had meant entering
              // it a second time. Ordering for someone else, it changes their
              // address, not the customer's own.
              if (forSomeoneElse) {
                void chooseTheirAddress();
              } else {
                void AddressPickerSheet.show();
              }
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: AppColors.primary }}>Change</Text>
              <View style={{ width: 2 }} />
              <Icon name="chevron_right_rounded" color={AppColors.primary} size={18} />
            </View>
          </Pressable>
        </View>

        <View style={{ height: 12 }} />

        {/* Address Details */}
        <View style={{ paddingLeft: 46.0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 14.5, fontWeight: '900', color: ink }}>{addressLabel}</Text>
            <View style={{ width: 8 }} />
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                backgroundColor: isDark ? palette.bg('#0C4A6E') : palette.bg('#E0F2FE'),
                borderRadius: 4,
              }}
            >
              <Text
                style={{
                  fontSize: 8.5,
                  fontWeight: '900',
                  color: isDark ? palette.fg('#38BDF8') : palette.fg('#0284C7'),
                }}
              >
                {forSomeoneElse && theirAddress != null ? 'FOR SOMEONE ELSE' : 'DEFAULT'}
              </Text>
            </View>
          </View>
          <View style={{ height: 4 }} />
          <Text style={{ fontSize: 12, color: muted, fontWeight: '500', lineHeight: 12 * 1.35 }}>{fullAddressStr}</Text>
          {receiver != null && (
            <Text style={{ marginTop: 4, fontSize: 12, fontWeight: '600', color: ink }}>
              {`Rider will call ${receiver.name} · ${receiver.phone}`}
            </Text>
          )}
        </View>

        <View style={{ height: 14 }} />

        {/* Inner Sub-Banner: Delivering to Home • 2.6 km away */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 12,
            paddingVertical: 10,
            backgroundColor: isDark ? palette.bg('#0F172A') : palette.bg('#FAF6F4'),
            borderRadius: 12,
            borderWidth: 1,
            borderColor: isDark ? palette.line('#334155') : withAlpha(AppColors.primary, 0.15),
          }}
        >
          <View
            style={{
              width: 32,
              height: 32,
              backgroundColor: withAlpha(AppColors.primary, 0.12),
              borderRadius: 8,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="directions_bike_rounded" color={AppColors.primary} size={18} />
          </View>
          <View style={{ width: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 12, color: isDark ? Colors.white : palette.fg('#0F172A'), fontWeight: '700' }}>
              {/* "2.6" used to stand in for an unknown distance. */}
              {`Delivering to ${addressLabel}${distanceKm != null ? ` • ${distanceKm.toFixed(1)} km away` : ''}`}
            </Text>
            {/* Only the restaurant's own estimate — never a made-up range when it is unknown. */}
            {eta.length > 0 && (
              <>
                <View style={{ height: 2 }} />
                <Text style={{ fontSize: 12, fontWeight: '800', color: AppColors.primary }}>
                  {`Estimated delivery in ${eta}`}
                </Text>
              </>
            )}
          </View>
        </View>
      </View>
    );
  })();

  // ---------------------------------------------------------------------------
  // Bill rows
  // ---------------------------------------------------------------------------
  const billRow = (
    label: string,
    amount: number,
    {
      info,
      onInfo,
      highlight = false,
      freeWhenZero = false,
    }: { info?: string; onInfo?: () => void; highlight?: boolean; freeWhenZero?: boolean } = {},
  ) => {
    // A charge that is waived reads "FREE", in green, rather than "₹0".
    const free = freeWhenZero && amount === 0;
    const showInfo =
      onInfo ?? (info == null ? undefined : () => void FeeInfoSheet.simple({ title: label, message: info }));
    const negative = amount < 0;
    const labelRow = (
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ fontSize: 13, color: muted, fontWeight: '500' }}>{label}</Text>
        {showInfo != null && (
          <>
            <View style={{ width: 4 }} />
            <Icon
              name="info_outline_rounded"
              size={13}
              color={isDark ? palette.fg('#64748B') : palette.fg('#94A3B8')}
            />
          </>
        )}
      </View>
    );
    return (
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        {/* The "i" was drawn but never wired up; tapping the label or icon
            now opens a sheet saying what the charge is. */}
        {showInfo != null ? <Pressable onPress={showInfo}>{labelRow}</Pressable> : labelRow}
        <Text
          style={{
            fontSize: 13.5,
            fontWeight: '800',
            color: highlight || free ? palette.fg('#16A34A') : isDark ? Colors.white : '#0F172A',
          }}
        >
          {free ? 'FREE' : `${negative ? '-' : ''}${rupees(Math.abs(amount))}`}
        </Text>
      </View>
    );
  };

  /// Stands in for the bill rows when the server has not priced this cart.
  ///
  /// Occupies the same slot as the rows so the card keeps its shape, and shows
  /// the server's own reason — "Restaurant is currently closed", "…only
  /// delivers within 4 km" — because that is the part the user can act on.
  const billUnavailable = (c: CheckoutState) => {
    const m = isDark ? '#94A3B8' : '#64748B';

    if (c.isCalculating && c.error == null) {
      return (
        <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
          <View style={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="small" color={m} style={{ transform: [{ scale: 0.6 }] }} />
          </View>
          <View style={{ width: 8 }} />
          <Text style={{ fontSize: 12.5, fontWeight: '600', color: m }}>Calculating your bill...</Text>
        </View>
      );
    }

    return (
      <View style={{ alignSelf: 'stretch' }}>
        <Text
          style={{
            fontSize: 12.5,
            fontWeight: '600',
            color: isDark ? palette.fg('#FCA5A5') : palette.fg('#B91C1C'),
          }}
        >
          {c.error ?? 'Bill unavailable right now.'}
        </Text>
        <View style={{ height: 8 }} />
        <Pressable
          style={{ alignSelf: 'flex-start' }}
          onPress={() => {
            Haptics.light();
            void ref.read(checkoutViewModelProvider.notifier).recalculate();
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="refresh_rounded" size={15} color={AppColors.primary} />
            <View style={{ width: 4 }} />
            <Text style={{ fontSize: 12.5, fontWeight: '800', color: AppColors.primary }}>Retry</Text>
          </View>
        </Pressable>
      </View>
    );
  };

  const billDetails = (() => {
    const p = checkout.pricing;

    // No server bill: say so. This used to fall back to hardcoded numbers, so a
    // rejected cart (restaurant closed, out of range) showed a complete bill
    // and only failed at "Place Order".
    if (p == null) {
      return billUnavailable(checkout);
    }

    const itemTotal = p.subtotal;
    const deliveryFee = p.deliveryFeeBeforeOffers;
    const packagingFee = p.packagingFee;
    const total = p.total;

    return (
      <View style={{ alignSelf: 'stretch' }}>
        {/* Collapsed, the card shows only what's payable; the per-charge
            breakdown opens from the header chevron. */}
        {showBillBreakdown && (
          <>
            {billRow('Item Total', itemTotal)}
            {/* Add-ons are part of Item Total; each one listed so the sum is checkable. */}
            {cart.items.map((it) => (
              <CartAddonLines key={it.id} item={it} color={muted} indent={8} fontSize={11.5} />
            ))}
            <View style={{ height: 6 }} />
            {billRow(p.deliverySurgeFee > 0 ? 'Delivery Fee (incl. surge)' : 'Delivery Fee', deliveryFee, {
              freeWhenZero: true,
              onInfo: () =>
                void FeeInfoSheet.delivery({
                  pricing: p,
                  freeDeliveryAbove: restaurant?.freeDeliveryAbove ?? null,
                }),
            })}
            <View style={{ height: 6 }} />
            {billRow('Packaging Fee', packagingFee, {
              freeWhenZero: true,
              info: 'Charged by the restaurant for packing your order.',
            })}
            {/* These were missing entirely, so the rows summed to less than
                "To Pay". Every charge the server applies gets a line. */}
            {p.quickDeliveryFee > 0 && (
              <>
                <View style={{ height: 6 }} />
                {billRow('Express Delivery', p.quickDeliveryFee, { info: 'Extra charge for express delivery.' })}
              </>
            )}
            {p.deliveryFeeGst > 0 && (
              <>
                <View style={{ height: 6 }} />
                {billRow('Delivery GST', p.deliveryFeeGst, {
                  info: OrderPricing.gstInfo(p.deliveryFeeGstRate, 'the delivery fee'),
                })}
              </>
            )}
            {p.platformFee > 0 && (
              <>
                <View style={{ height: 6 }} />
                {billRow('Platform Fee', p.platformFee, { info: 'A small fee that helps us run Quick Spicy.' })}
              </>
            )}
            {p.tax > 0 && (
              <>
                <View style={{ height: 6 }} />
                {billRow(p.gstRate > 0 ? `GST (${p.gstRate.toFixed(p.gstRate % 1 === 0 ? 0 : 1)}%)` : 'GST', p.tax, {
                  info: OrderPricing.gstInfo(p.gstRate, 'your food'),
                })}
              </>
            )}
            {p.tip > 0 && (
              <>
                <View style={{ height: 6 }} />
                {billRow('Tip for delivery partner', p.tip)}
              </>
            )}
            {p.offerRows.map((row) => (
              <React.Fragment key={row.label}>
                <View style={{ height: 6 }} />
                {billRow(row.label, -row.amount, { highlight: true })}
              </React.Fragment>
            ))}
            {p.roundOff > 0 && (
              <>
                <View style={{ height: 6 }} />
                {billRow('Round off', -p.roundOff)}
              </>
            )}
            <View style={{ height: 10 }} />

            {/* Dashed horizontal line separator */}
            <DashedHorizontalLine color={isDark ? '#334155' : '#E2E8F0'} />

            <View style={{ height: 10 }} />
          </>
        )}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 14, fontWeight: '900', color: AppColors.primary }}>To Pay</Text>
          <Text style={{ fontSize: 19, fontWeight: '900', color: AppColors.primary }}>{rupees(total)}</Text>
        </View>

        {/* Why the attached coupon isn't coming off, beside the total it would
            have changed — "Add ₹149 more" is only useful where the customer can
            see what they'd be adding to. */}
        {p.hasCouponError && (
          <>
            <View style={{ height: 10 }} />
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 10,
                paddingVertical: 8,
                backgroundColor: palette.bg(AppColors.primaryTint),
                borderRadius: 10,
                borderWidth: 1,
                borderColor: withAlpha(AppColors.primaryDeep, 0.25),
              }}
            >
              <Icon name="local_offer_outlined" size={14} color={palette.fg(AppColors.primaryDeep)} />
              <View style={{ width: 8 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: palette.fg('#7C2D12') }}>
                  {p.couponErrorMessage!}
                </Text>
              </View>
            </View>
          </>
        )}
      </View>
    );
  })();

  // ---------------------------------------------------------------------------
  // 3. Order Summary Card
  // ---------------------------------------------------------------------------
  const cartCount = cart.totalQuantity;
  // Real count only — this used to fall back to a literal "4 Items".
  const itemsText = `${cartCount} ${cartCount === 1 ? 'Item' : 'Items'}`;

  const orderSummaryCard = (
    <View style={[cardStyle, { padding: 16, alignItems: 'center' }]}>
      {/* Header Row */}
      <View
        style={{ alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View
            style={{
              width: 36,
              height: 36,
              backgroundColor: isDark ? withAlpha(AppColors.primary, 0.2) : '#F7EBE6',
              borderRadius: 10,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="shopping_bag_outlined" color={AppColors.primary} size={20} />
          </View>
          <View style={{ width: 10 }} />
          <Text style={{ fontSize: 16, fontWeight: '900', color: ink }}>Order Summary</Text>
        </View>
        <Pressable
          onPress={() => {
            Haptics.light();
            setShowBillBreakdown((v) => !v);
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: AppColors.primary }}>{itemsText}</Text>
            <View style={{ width: 2 }} />
            <Icon
              name={showBillBreakdown ? 'keyboard_arrow_up_rounded' : 'keyboard_arrow_down_rounded'}
              color={AppColors.primary}
              size={18}
            />
          </View>
        </Pressable>
      </View>

      <View style={{ height: 14 }} />

      {/* Bill Details List */}
      {billDetails}

      <View style={{ height: 14 }} />

      {/* Inner Promocodes Box */}
      <Pressable
        style={{ alignSelf: 'stretch' }}
        onPress={() => {
          Haptics.light();
          void CouponSheet.show();
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 12,
            paddingVertical: 10,
            backgroundColor: isDark ? withAlpha(AppColors.primary, 0.15) : '#F7EBE6',
            borderRadius: 12,
            borderWidth: 1,
            borderColor: withAlpha(AppColors.primary, isDark ? 0.3 : 0.2),
          }}
        >
          <View
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: withAlpha(AppColors.primary, 0.15),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="percent_rounded" color={AppColors.primary} size={16} />
          </View>
          <View style={{ width: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: '900', color: AppColors.primary }}>View Promocodes</Text>
            <View style={{ height: 1 }} />
            <Text style={{ fontSize: 10.5, color: muted, fontWeight: '500' }}>Apply code & save more</Text>
          </View>
          <Icon name="chevron_right_rounded" color={AppColors.primary} size={20} />
        </View>
      </Pressable>
    </View>
  );

  // ---------------------------------------------------------------------------
  // 3b. Tip card — presets from the admin via `GET /food/tips/config` (defaults
  // when it fails). Hidden only when the admin switched tipping off.
  // ---------------------------------------------------------------------------
  const showCustomTipDialog = async (config: TipConfig) => {
    const amount = await showDialog<number>({
      builder: (close) => <CustomTipDialog config={config} close={close} />,
    });
    if (amount != null && mountedRef.current) {
      void ref.read(checkoutViewModelProvider.notifier).setTip(amount);
    }
  };

  const tipCard = (() => {
    const config = tipConfigAsync.hasValue ? (tipConfigAsync.value ?? null) : null;
    if (config == null || !config.enabled || config.presets.length === 0) {
      return null;
    }

    const tipAmount = checkout.tipAmount;
    const isCustom = tipAmount > 0 && !config.presets.includes(Math.trunc(tipAmount));
    const tipMuted = isDark ? '#94A3B8' : '#64748B';

    return (
      <View style={[cardStyle, { padding: 16 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Icon name="volunteer_activism_rounded" color={AppColors.primary} size={20} />
          <View style={{ width: 8 }} />
          <Text style={{ flex: 1, fontSize: 14, fontWeight: '900', color: ink }}>Tip your delivery partner</Text>
          {tipAmount > 0 && (
            <Pressable
              hitSlop={8}
              onPress={() => {
                Haptics.light();
                void ref.read(checkoutViewModelProvider.notifier).setTip(0);
              }}
            >
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: AppColors.primary }}>Remove</Text>
            </Pressable>
          )}
        </View>
        <View style={{ height: 4 }} />
        <Text style={{ fontSize: 11.5, color: tipMuted, fontWeight: '500' }}>
          Goes to them in full, on top of their delivery earning
        </Text>
        <View style={{ height: 12 }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {config.presets.map((amount) => (
            <MaterialChip
              key={amount}
              label={`₹${amount}`}
              selected={tipAmount === amount}
              choice
              onPress={() => {
                Haptics.light();
                void ref.read(checkoutViewModelProvider.notifier).setTip(tipAmount === amount ? 0 : amount);
              }}
            />
          ))}
          <MaterialChip
            label={isCustom ? `₹${tipAmount.toFixed(0)}` : 'Custom'}
            selected={isCustom}
            choice={false}
            onPress={() => void showCustomTipDialog(config)}
          />
        </View>
      </View>
    );
  })();

  // ---------------------------------------------------------------------------
  // 4. Payment Methods Card
  // ---------------------------------------------------------------------------
  const buildPaymentOptionRow = ({
    index,
    icon,
    title,
    subtitle,
    recommendedTag,
    logos = [],
    disabled = false,
  }: {
    index: number;
    icon: (color: string) => React.ReactNode;
    title: string;
    subtitle: string;
    recommendedTag?: string;
    logos?: ImageSourcePropType[];
    disabled?: boolean;
  }) => {
    const isSelected = selectedPaymentMethodIndex === index;
    const iconThemeColor = isSelected ? AppColors.primary : isDark ? '#94A3B8' : '#64748B';

    return (
      <Pressable
        disabled={disabled}
        accessibilityState={{ disabled, selected: isSelected }}
        style={{ opacity: disabled ? 0.5 : 1 }}
        onPress={() => {
          Haptics.light();
          setSelectedPaymentMethodIndex(index);
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 12,
            paddingVertical: 10,
            backgroundColor: isSelected
              ? isDark
                ? withAlpha(AppColors.primary, 0.15)
                : '#F7EBE6'
              : isDark
                ? '#0F172A'
                : Colors.white,
            borderRadius: 14,
            borderWidth: isSelected ? 1.5 : 1,
            borderColor: isSelected ? AppColors.primary : isDark ? '#334155' : '#E2E8F0',
          }}
        >
          {/* Radio Button */}
          <View
            style={{
              width: 18,
              height: 18,
              borderRadius: 9,
              borderWidth: 1.8,
              borderColor: isSelected ? AppColors.primary : isDark ? '#475569' : '#CBD5E1',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isSelected && <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: AppColors.primary }} />}
          </View>

          <View style={{ width: 10 }} />

          {/* Icon Box — brand logos keep their own colours; only plain icons
              take the selection colour. */}
          <View style={{ width: 32, height: 20, alignItems: 'center', justifyContent: 'center' }}>
            {icon(iconThemeColor)}
          </View>

          <View style={{ width: 10 }} />

          {/* Title & Subtitle */}
          <View style={{ flex: 1 }}>
            {/* Shrinks to fit instead of cutting to "Cash on Deli…" on narrow phones. */}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.5}
              style={{ fontSize: 13.5, fontWeight: '800', color: isDark ? Colors.white : palette.fg('#0F172A') }}
            >
              {title}
            </Text>
            <View style={{ height: 1 }} />
            {/* Brand logos say it better than a list of names; the subtitle is
                the fallback for methods without any. */}
            {logos.length > 0 ? (
              <View style={{ paddingTop: 3, flexDirection: 'row', alignItems: 'center' }}>
                {logos.map((logo, i) => (
                  <React.Fragment key={i}>
                    <AssetImage source={logo} height={12} />
                    <View style={{ width: 8 }} />
                  </React.Fragment>
                ))}
              </View>
            ) : (
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 10.5,
                  color: isDark ? palette.fg('#94A3B8') : palette.fg('#64748B'),
                  fontWeight: '500',
                }}
              >
                {subtitle}
              </Text>
            )}
          </View>

          {/* Right Tag or Brand Badges */}
          {recommendedTag != null && (
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                backgroundColor: isDark ? palette.bg('#0C4A6E') : palette.bg('#E0F2FE'),
                borderRadius: 4,
              }}
            >
              <Text
                style={{
                  fontSize: 8.5,
                  fontWeight: '800',
                  color: isDark ? palette.fg('#38BDF8') : palette.fg('#0284C7'),
                }}
              >
                {recommendedTag}
              </Text>
            </View>
          )}

          <View style={{ width: 6 }} />
          <Icon
            name={isSelected ? 'keyboard_arrow_down_rounded' : 'chevron_right_rounded'}
            color={isSelected ? AppColors.primary : isDark ? '#64748B' : '#94A3B8'}
            size={18}
          />
        </View>
      </Pressable>
    );
  };

  /// One payment method by its selection index; the indices match
  /// [paymentMethod] and [gatewayMethod]. Icons and logos keep their brand colours.
  const paymentOption = (index: number) => {
    switch (index) {
      case 1:
        return buildPaymentOptionRow({
          index: 1,
          icon: () => <Icon name="credit_card_rounded" size={20} color={palette.fg('#1434CB')} />,
          title: 'Credit / Debit Card',
          subtitle: 'Visa, Mastercard, RuPay & more',
          logos: [IMG.ic_visa, IMG.ic_mastercard, IMG.ic_rupay],
        });
      case 2:
        return buildPaymentOptionRow({
          index: 2,
          icon: () => <Icon name="account_balance_rounded" size={20} color={palette.fg('#0B5394')} />,
          title: 'Net Banking',
          subtitle: 'Pay from your bank account',
          logos: [IMG.ic_sbi, IMG.ic_hdfc, IMG.ic_icici],
        });
      // Pays from the customer's Minto balance (`wallet` on the server). It
      // was labelled "PhonePe, Paytm, Amazon Pay", none of which it uses.
      case 3:
        return buildPaymentOptionRow({
          index: 3,
          icon: () => <AssetImage source={IMG.logo} width={32} height={20} />,
          title: 'Quick Spicy Wallet',
          // Switched off in this area: still listed, so the balance shows.
          subtitle: walletBalance != null ? `Balance: ₹${walletBalance.toFixed(2)}` : 'Pay from your Quick Spicy balance',
          disabled: !walletOk,
        });
      case 4:
        return buildPaymentOptionRow({
          index: 4,
          icon: () => <Icon name="payments_rounded" size={20} color={palette.fg('#16A34A')} />,
          title: 'Cash on Delivery',
          subtitle: 'Pay in cash when your order arrives',
        });
      default:
        return buildPaymentOptionRow({
          index: 0,
          icon: () => <AssetImage source={IMG.ic_upi} width={32} height={20} />,
          title: 'UPI',
          subtitle: 'Pay easily using any UPI app',
          logos: [IMG.ic_phonepe],
        });
    }
  };

  const paymentMethodsCard = (
    <View style={[cardStyle, { padding: 16 }]}>
      {/* Title Row */}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View
          style={{
            width: 36,
            height: 36,
            backgroundColor: isDark ? withAlpha(AppColors.primary, 0.2) : '#F7EBE6',
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="account_balance_wallet_outlined" color={AppColors.primary} size={20} />
        </View>
        <View style={{ width: 10 }} />
        <Text style={{ fontSize: 16, fontWeight: '900', color: ink }}>Payment Methods</Text>
      </View>

      <View style={{ height: 14 }} />

      {/* Only what the server will accept for this cart. */}
      {[0, 1, 2, 3, 4]
        .filter((index) => (isOnlineIndex(index) ? onlineOk : index === 4 ? codOk : true))
        .map((index) => (
          <React.Fragment key={index}>
            {paymentOption(index)}
            <View style={{ height: 8 }} />
          </React.Fragment>
        ))}
      {[
        availability?.noneAvailable ? availability.noneMessage : '',
        !onlineOk ? (availability?.onlineMessage ?? '') : '',
        !walletOk ? (availability?.walletMessage ?? '') : '',
        !codOk
          ? availability?.codAvailable === false
            ? availability.codMessage
            : codLimit != null
              ? `Cash on Delivery is not available for orders of ₹${codLimit.toFixed(0)} or more.`
              : ''
          : '',
      ]
        .filter((m) => m.length > 0)
        .map((m) => (
          <View key={m} style={{ paddingTop: 2, flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="info_outline_rounded" size={15} color={palette.fg('#64748B')} />
            <View style={{ width: 6 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11.5, color: palette.fg('#64748B') }}>{m}</Text>
            </View>
          </View>
        ))}
    </View>
  );

  // ---------------------------------------------------------------------------
  // 5. 100% Secure Payments Banner Card
  // ---------------------------------------------------------------------------
  const securePaymentsCard = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        padding: 12,
        backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg('#F8FAFC'),
        borderRadius: 14,
        borderWidth: 1,
        borderColor: isDark ? palette.line('#334155') : palette.line('#E2E8F0'),
      }}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          backgroundColor: withAlpha(AppColors.primary, 0.12),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="verified_user_rounded" color={AppColors.primary} size={18} />
      </View>
      <View style={{ width: 10 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 12.5, fontWeight: '900', color: AppColors.primary }}>Secure online payments</Text>
        <View style={{ height: 1 }} />
        <Text style={{ fontSize: 10.5, color: muted, fontWeight: '500' }}>Your payment details are safe with us</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text
          style={{
            fontSize: 8.5,
            fontWeight: '800',
            color: isDark ? palette.fg('#94A3B8') : palette.fg('#475569'),
          }}
        >
          Powered by Razorpay
        </Text>
        <View style={{ height: 2 }} />
        <View
          style={{
            paddingHorizontal: 4,
            paddingVertical: 1,
            backgroundColor: palette.bg('#E0F2FE'),
            borderRadius: 3,
          }}
        >
          <Text style={{ fontSize: 7.5, fontWeight: '900', color: palette.fg('#0284C7') }}>PCI DSS COMPLIANT</Text>
        </View>
      </View>
    </View>
  );

  // ---------------------------------------------------------------------------
  // 6. Bottom Sticky Checkout Footer Bar
  // ---------------------------------------------------------------------------
  const footerTotal = checkout.pricing?.total;
  const footerDiscount = (checkout.pricing?.offerRows ?? []).reduce((sum, r) => sum + r.amount, 0);
  // The server would not price this order (too far, closed): say why here, next
  // to the button, and do not offer to place it. Signed out or without an
  // address, the button still leads to the step that is missing.
  const exploring = useWatch(exploringHereProvider);
  const signedIn = useWatch(authViewModelProvider).value != null;
  const noBill = footerTotal == null && cart.items.length > 0 && signedIn && !exploring && deliveryAddress() != null;
  const billProblem = noBill ? checkout.error : null;
  const needsOtherAddress = billProblem != null && /different address/i.test(billProblem);
  // While the bill is being worked out the total on show is the old one.
  const buttonOff = isPlacingOrder || (noBill && !needsOtherAddress) || (footerTotal != null && checkout.isCalculating);
  const bottomCheckoutBar = (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 12,
        backgroundColor: isDark ? palette.bg('#1E293B') : palette.bg(Colors.white),
        shadowColor: '#000',
        shadowOpacity: isDark ? 0.3 : 0.06,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: -4 },
        elevation: 6,
      }}
    >
      {billProblem != null && (
        <Text style={{ marginBottom: 8, fontSize: 12, fontWeight: '600', color: isDark ? palette.fg('#FCA5A5') : palette.fg('#B91C1C') }}>
          {billProblem}
        </Text>
      )}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View>
          <Text style={{ fontSize: 11, color: muted, fontWeight: '600' }}>To Pay</Text>
          <Text style={{ fontSize: 18, fontWeight: '900', color: isDark ? Colors.white : palette.fg('#0F172A') }}>
            {footerTotal != null ? rupees(footerTotal) : noBill && billProblem == null ? 'Calculating…' : '--'}
          </Text>
          <Pressable onPress={revealBillDetails}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ fontSize: 10.5, fontWeight: '800', color: AppColors.primary }}>View Details</Text>
              <View style={{ width: 1 }} />
              <Icon name="keyboard_arrow_down_rounded" size={14} color={AppColors.primary} />
            </View>
          </Pressable>
        </View>

        {/* Place Order Button */}
        <Pressable
          disabled={buttonOff}
          onPress={() =>
            void (needsOtherAddress ? (forSomeoneElse ? chooseTheirAddress() : AddressPickerSheet.show()) : placeOrder())
          }
        >
          <View
            style={{
              height: 48,
              paddingHorizontal: 36,
              backgroundColor: buttonOff ? withAlpha(AppColors.primary, 0.6) : AppColors.primary,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isPlacingOrder ? (
              <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="small" color={Colors.white} />
              </View>
            ) : (
              <Text style={{ fontSize: 15, fontWeight: '900', color: Colors.white }}>
                {needsOtherAddress ? 'Change Address' : 'Place Order'}
              </Text>
            )}
          </View>
        </Pressable>
      </View>
      <View style={{ height: 6 }} />
      {footerDiscount > 0 && (
        <Text style={{ fontSize: 10.5, color: muted, fontWeight: '600' }}>
          {`You will save ₹${footerDiscount.toFixed(0)} on this order`}
        </Text>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: isDark ? AppColors.backgroundDark : palette.bg('#FAFDFF') }}>
      <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        {/* 1. Top Header Bar */}
        {topHeader}

        {/* Pull down to re-price the bill: prices, fees and tips the admin
            changed show without leaving checkout. */}
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: 16.0 }}
          alwaysBounceVertical
          keyboardShouldPersistTaps="handled"
          onLayout={(e) => {
            viewportHeight.current = e.nativeEvent.layout.height;
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              colors={[theme.colorScheme.primary]}
              tintColor={theme.colorScheme.primary}
              onRefresh={async () => {
                setRefreshing(true);
                try {
                  await refreshBill();
                } finally {
                  if (mountedRef.current) setRefreshing(false);
                }
              }}
            />
          }
        >
          <View style={{ height: 12 }} />

          {/* 2. Delivery Address Card */}
          {deliveryAddressCard}

          <View style={{ height: 16 }} />

          {/* 3. Order Summary Card */}
          <View
            onLayout={(e) => {
              orderSummaryLayout.current = { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height };
              if (revealPending.current) scrollSummaryIntoView();
            }}
          >
            {orderSummaryCard}
          </View>

          <View style={{ height: 12 }} />

          {/* 3a. A note for the kitchen, and one for the rider */}
          {restaurantNoteCard}
          <View style={{ height: 10 }} />
          {deliveryNoteCard}

          <View style={{ height: 16 }} />

          {/* 3b. Tip Your Delivery Partner Card */}
          {tipCard}

          <View style={{ height: 16 }} />

          {/* 4. Payment Methods Card */}
          {paymentMethodsCard}

          <View style={{ height: 16 }} />

          {/* 5. 100% Secure Payments Banner */}
          {onlineOk && securePaymentsCard}

          <View style={{ height: 16 }} />

          {/* Last, right above the Place Order bar. */}
          {recipientCard}

          <View style={{ height: 24 }} />
        </ScrollView>

        {/* 6. Bottom Sticky Checkout Footer Bar */}
        {bottomCheckoutBar}
      </View>
    </View>
  );
}

// -----------------------------------------------------------------------------
// Pieces
// -----------------------------------------------------------------------------

/** The receiver's-address picker sheet (ListView of ListTiles + "Add a new address"). */
function ReceiverAddressSheet({
  saved,
  selectedId,
  onPick,
  onAddNew,
}: {
  saved: AddressModel[];
  selectedId: string | null;
  onPick: (a: AddressModel) => void;
  onAddNew: () => void;
}) {
  const palette = usePalette();
  const theme = useAppTheme();
  const { height } = useWindowDimensions();
  return (
    <View style={{ maxHeight: height * 0.7 }}>
      <ScrollView contentContainerStyle={{ paddingLeft: 20, paddingTop: 20, paddingRight: 20, paddingBottom: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: '900', color: palette.fg('#0F172A') }}>
          Choose the receiver's address
        </Text>
        <View style={{ height: 8 }} />
        {saved.map((a) => (
          <Pressable key={a.id} onPress={() => onPick(a)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, minHeight: 72 }}>
              <Icon name="location_on_outlined" size={24} color={AppColors.primary} />
              <View style={{ width: 16 }} />
              <View style={{ flex: 1 }}>
                <Text style={[theme.textTheme.bodyLarge, { fontWeight: '800' }]}>
                  {a.title.length > 0 ? a.title : a.type}
                </Text>
                <Text
                  numberOfLines={2}
                  style={[theme.textTheme.bodyMedium, { color: theme.isDark ? '#CAC4D0' : '#49454F' }]}
                >
                  {a.fullAddress}
                </Text>
              </View>
              {a.id === selectedId && (
                <>
                  <View style={{ width: 16 }} />
                  <Icon name="check_circle_rounded" size={24} color={AppColors.primary} />
                </>
              )}
            </View>
          </Pressable>
        ))}
        <Pressable onPress={onAddNew}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              paddingLeft: 12,
              paddingRight: 16,
              paddingVertical: 8,
              minHeight: 40,
            }}
          >
            <Icon name="add_location_alt_outlined" size={18} color={theme.colorScheme.primary} />
            <View style={{ width: 8 }} />
            <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: 0.5, color: theme.colorScheme.primary }}>
              Add a new address
            </Text>
          </View>
        </Pressable>
      </ScrollView>
    </View>
  );
}

/** Receiver name / phone field: prefix icon + divider, filled, 14 radius, primary focus border. */
function RecipientField({
  value,
  onChangeText,
  hint,
  icon,
  isDark,
  border,
  keyboardType,
  maxLength,
  autoCapitalize,
  returnKeyType,
}: {
  value: string;
  onChangeText: (t: string) => void;
  hint: string;
  icon: string;
  isDark: boolean;
  border: string;
  keyboardType?: 'phone-pad';
  maxLength?: number;
  autoCapitalize?: 'words';
  returnKeyType?: 'next';
}) {
  const palette = usePalette();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: isDark ? palette.bg('#0F172A') : palette.bg('#FAFAFA'),
        borderRadius: 14,
        borderWidth: focused ? 1.5 : 1,
        borderColor: focused ? AppColors.primary : border,
      }}
    >
      <View style={{ paddingLeft: 14, paddingRight: 10, flexDirection: 'row', alignItems: 'center' }}>
        <Icon name={icon} size={20} color={isDark ? palette.fg('#94A3B8') : palette.fg('#475569')} />
        <View style={{ width: 12 }} />
        <View style={{ width: 1, height: 22, backgroundColor: isDark ? palette.bg('#334155') : palette.bg('#E2E8F0') }} />
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={hint}
        placeholderTextColor={isDark ? palette.fg('#64748B') : palette.fg('#6B7280')}
        keyboardType={keyboardType}
        maxLength={maxLength}
        autoCapitalize={autoCapitalize}
        returnKeyType={returnKeyType}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          flex: 1,
          fontSize: value.length === 0 ? 13.5 : 14,
          fontWeight: '400',
          color: isDark ? Colors.white : palette.fg('#0F172A'),
          paddingVertical: 14,
          paddingHorizontal: 14,
        }}
      />
    </View>
  );
}

/** Material 3 ChoiceChip / ActionChip with the app's labelLarge (16, w600). */
function MaterialChip({
  label,
  selected,
  choice,
  onPress,
}: {
  label: string;
  selected: boolean;
  choice: boolean;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  const isDark = theme.isDark;
  // ColorScheme.light/dark(secondary: primaryButton): secondaryContainer
  // defaults to secondary, onSecondaryContainer to onSecondary (black).
  const selectedBg = theme.colorScheme.secondary;
  const labelColor = selected
    ? '#000000'
    : choice
      ? isDark
        ? '#CAC4D0'
        : '#49454F'
      : theme.colorScheme.onSurface;
  return (
    <Pressable onPress={onPress}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 32,
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderRadius: 8,
          borderWidth: selected ? 0 : 1,
          borderColor: isDark ? '#49454F' : '#CAC4D0',
          backgroundColor: selected ? selectedBg : 'transparent',
        }}
      >
        {selected && <Icon name="check" size={18} color={labelColor} />}
        <Text
          style={{
            paddingHorizontal: 8,
            fontSize: 16,
            fontWeight: '600',
            letterSpacing: 0.5,
            color: labelColor,
          }}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

function CustomTipDialog({ config, close }: { config: TipConfig; close: (v?: number) => void }) {
  const theme = useAppTheme();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(true);
  const input = theme.input;
  return (
    <View>
      <Text style={[theme.textTheme.headlineSmall]}>Add a custom tip</Text>
      <View style={{ height: 16 }} />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: input.fillColor,
          borderRadius: input.radius,
          borderWidth: focused ? 1.5 : 1,
          borderColor: focused ? input.focusedBorderColor : input.borderColor,
          paddingHorizontal: input.paddingHorizontal,
        }}
      >
        <Text style={theme.textTheme.bodyLarge}>₹ </Text>
        <TextInput
          value={text}
          onChangeText={setText}
          autoFocus
          keyboardType="number-pad"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{ flex: 1, paddingVertical: input.paddingVertical }}
        />
      </View>
      {config.maxAmount != null && (
        <Text
          style={{
            fontSize: 12,
            marginTop: 4,
            marginHorizontal: input.paddingHorizontal,
            color: theme.isDark ? '#CAC4D0' : '#49454F',
          }}
        >
          {`Up to ₹${config.maxAmount.toFixed(0)}`}
        </Text>
      )}
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Pressable onPress={() => close()} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: 0.5, color: theme.colorScheme.primary }}>
            Cancel
          </Text>
        </Pressable>
        <View style={{ width: 8 }} />
        <Pressable
          onPress={() => {
            const parsed = parseFloat(text);
            const value = Number.isNaN(parsed) || !/^\s*[-+]?\d*\.?\d+([eE][-+]?\d+)?\s*$/.test(text) ? 0 : parsed;
            if (value <= 0) return;
            if (config.maxAmount != null && value > config.maxAmount) {
              AppSnackbar.error(`The most you can add is ₹${config.maxAmount.toFixed(0)}`);
              return;
            }
            close(value);
          }}
          style={{ paddingHorizontal: 12, paddingVertical: 10 }}
        >
          <Text style={{ fontSize: 16, fontWeight: '600', letterSpacing: 0.5, color: theme.colorScheme.primary }}>
            Add
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/// Custom Dashed Horizontal Line for Order Summary
function DashedHorizontalLine({ color }: { color: string }) {
  const [width, setWidth] = useState(0);
  const dashes: number[] = [];
  for (let startX = 0; startX < width; startX += 4 + 3) dashes.push(startX);
  return (
    <View style={{ alignSelf: 'stretch', height: 1 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <Svg width={width} height={1}>
          {dashes.map((x) => (
            <Line key={x} x1={x} y1={0.5} x2={x + 4} y2={0.5} stroke={color} strokeWidth={1.0} />
          ))}
        </Svg>
      )}
    </View>
  );
}

/// The note editor. It owns its text state, so it lives exactly as long as the sheet.
function NoteSheet({
  title,
  hint,
  footer,
  initial,
}: {
  title: string;
  hint: string;
  footer: string;
  initial: string;
}) {
  const palette = usePalette();
  const theme = useAppTheme();
  const pop = useOverlayClose();
  const [text, setText] = useState(initial);
  const [focused, setFocused] = useState(true);
  const input = theme.input;
  return (
    // RN: the keyboard inset (MediaQuery.viewInsets) is handled by the sheet host's KeyboardAvoidingView.
    <View style={{ paddingLeft: 20, paddingTop: 20, paddingRight: 20, paddingBottom: 16 }}>
      <Text style={{ fontSize: 18, fontWeight: '900', color: palette.fg('#0F172A') }}>{title}</Text>
      <View style={{ height: 14 }} />
      <TextInput
        value={text}
        onChangeText={setText}
        autoFocus
        multiline
        numberOfLines={3}
        maxLength={200}
        autoCapitalize="sentences"
        placeholder={hint}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          backgroundColor: input.fillColor,
          borderRadius: input.radius,
          borderWidth: focused ? 1.5 : 1,
          borderColor: focused ? input.focusedBorderColor : input.borderColor,
          paddingHorizontal: input.paddingHorizontal,
          paddingVertical: input.paddingVertical,
          // maxLines: 3
          maxHeight: input.paddingVertical * 2 + 16 * 1.5 * 3,
          textAlignVertical: 'top',
        }}
      />
      {/* maxLength counter */}
      <Text
        style={{
          alignSelf: 'flex-end',
          fontSize: 12,
          marginTop: 4,
          marginRight: input.paddingHorizontal,
          color: theme.isDark ? '#CAC4D0' : '#49454F',
        }}
      >
        {`${text.length}/200`}
      </Text>
      <Text style={{ fontSize: 12, lineHeight: 12 * 1.4, color: palette.fg('#64748B') }}>{footer}</Text>
      <View style={{ height: 16 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          style={{ flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center' }}
          onPress={() => pop('')}
        >
          <Text style={{ fontSize: 16, fontWeight: '700', letterSpacing: 0.5, color: theme.colorScheme.primary }}>
            Clear
          </Text>
        </Pressable>
        <View style={{ width: 12 }} />
        <Pressable
          style={{
            flex: 1,
            minHeight: 48,
            backgroundColor: AppColors.primary,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onPress={() => {
            pop(text.trim());
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: '800', letterSpacing: 0.5, color: Colors.white }}>Save</Text>
        </Pressable>
      </View>
    </View>
  );
}

