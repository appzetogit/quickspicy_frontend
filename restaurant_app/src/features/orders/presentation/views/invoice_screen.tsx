import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { useAppTheme } from '../../../../presentation/branding/app_theme';
import { AppColors } from '../../../../config/theme/app_colors';
import { RestaurantModel } from '../../../auth/domain/restaurant_model';
import { OrderItemModel, OrderModel } from '../../domain/order_model';
import { restaurantProfileControllerProvider } from '../../../restaurant_profile/presentation/controllers/restaurant_profile_controller';

export interface InvoiceScreenProps {
  order: OrderModel;
  /** RN: how this page is left when it is shown as a sheet rather than a route. Defaults to `router.pop()`. */
  onClose?: () => void;
}

/// Tax invoice for one completed order.
///
/// Every figure comes from the order the backend returned and from the
/// restaurant's own profile — nothing here is defaulted or invented, because a
/// seller hands this to a customer and an auditor reads it as a record of what
/// was actually charged.
///
/// The preview supplies the view, print and share actions, so this screen
/// owns nothing but the document itself.
export function InvoiceScreen({ order, onClose }: InvoiceScreenProps) {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const profileAsync = useWatch(restaurantProfileControllerProvider);

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      <View
        style={{
          paddingTop: insets.top,
          backgroundColor: theme.appBar.backgroundColor,
        }}
      >
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 }}>
          <Pressable
            onPress={() => (onClose ? onClose() : router.pop())}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" size={24} color={theme.appBar.foregroundColor} />
          </Pressable>
          <Text style={[theme.appBar.titleStyle, { color: theme.appBar.foregroundColor, marginLeft: 12 }]}>Invoice</Text>
        </View>
      </View>
      {profileAsync.when({
        loading: () => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator size="large" color={theme.colorScheme.primary} />
          </View>
        ),
        error: () => (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ padding: 24, alignItems: 'center' }}>
              <Text style={{ textAlign: 'center' }}>
                Could not load your outlet details, which the invoice needs for the seller section.
              </Text>
              <View style={{ height: 16 }} />
              <Pressable
                onPress={() => void ref.read(restaurantProfileControllerProvider.notifier).refresh()}
                style={{
                  backgroundColor: theme.button.backgroundColor,
                  borderRadius: 20,
                  paddingHorizontal: 24,
                  paddingVertical: 10,
                }}
              >
                <Text style={{ color: theme.button.foregroundColor, fontWeight: '500' }}>Retry</Text>
              </Pressable>
            </View>
          </View>
        ),
        data: (restaurant) => <PdfPreview order={order} restaurant={restaurant} />,
      })}
    </View>
  );
}

/// RN stand-in for printing's PdfPreview: the document rendered on screen,
/// with print and share actions beneath it.
function PdfPreview({ order, restaurant }: { order: OrderModel; restaurant: RestaurantModel }) {
  const insets = useSafeAreaInsets();
  const html = useMemo(() => buildOrderInvoiceHtml({ order, restaurant }), [order, restaurant]);
  const [busy, setBusy] = useState(false);

  const print = async () => {
    try {
      await Print.printAsync({ html });
    } catch (e) {
      console.log(`[invoice] print failed: ${e}`);
    }
  };

  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const uri = await buildOrderInvoicePdf({ order, restaurant });
      // RN: the file name `invoice_<id>.pdf` is not settable without a file-system
      // package; the dialog title carries it instead.
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: `invoice_${order.displayId}.pdf`,
      });
    } catch (e) {
      console.log(`[invoice] share failed: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#9E9E9E' }}>
      <WebView originWhitelist={['*']} source={{ html }} style={{ flex: 1, backgroundColor: 'transparent' }} />
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'center',
          paddingBottom: insets.bottom,
          height: 56 + insets.bottom,
          backgroundColor: AppColors.primary,
        }}
      >
        <Pressable onPress={() => void print()} style={{ padding: 12, marginHorizontal: 8 }}>
          <Icon name="print" size={24} color="#FFFFFF" />
        </Pressable>
        <Pressable onPress={() => void share()} style={{ padding: 12, marginHorizontal: 8 }}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Icon name="share" size={24} color="#FFFFFF" />}
        </Pressable>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Document
// ---------------------------------------------------------------------------

/// Page size in PDF points (1/72 in), with an even margin — the subset of
/// pdf's PdfPageFormat the invoice reads.
export class PdfPageFormat {
  constructor(
    readonly width: number,
    readonly height: number,
    readonly margin: number = 0,
  ) {}
  get availableWidth(): number {
    return this.width - 2 * this.margin;
  }
  static readonly cm = 72 / 2.54;
  static readonly mm = 72 / 25.4;
  static readonly a4 = new PdfPageFormat(21 * PdfPageFormat.cm, 29.7 * PdfPageFormat.cm, 2 * PdfPageFormat.cm);
  static readonly roll57 = new PdfPageFormat(57 * PdfPageFormat.mm, Infinity, 5 * PdfPageFormat.mm);
  static readonly roll80 = new PdfPageFormat(80 * PdfPageFormat.mm, Infinity, 5 * PdfPageFormat.mm);
}

// RN: Helvetica in pdf/printing lacked ₹ and needed a fallback font; the HTML
// renderer's system fonts already carry the glyph.
function rs(amount: number): string {
  return `₹${amount.toFixed(2)}`;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// DateFormat('d MMM yyyy, h:mm a').
function formatInvoiceDate(d: Date): string {
  const h = d.getHours() % 12 === 0 ? 12 : d.getHours() % 12;
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${h}:${mm} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

/// Builds the invoice PDF and returns its file URI. Extracted so it can be
/// rendered without building a screen.
export async function buildOrderInvoicePdf({
  order,
  restaurant,
  format = PdfPageFormat.a4,
}: {
  order: OrderModel;
  restaurant: RestaurantModel;
  format?: PdfPageFormat;
}): Promise<string> {
  const html = buildOrderInvoiceHtml({ order, restaurant, format });
  const { uri } = await Print.printToFileAsync({
    html,
    width: Math.round(format.width),
    // A roll has no fixed page height; the page is sized to the content.
    ...(Number.isFinite(format.height) ? { height: Math.round(format.height) } : {}),
  });
  return uri;
}

/// The invoice as an HTML document — what the preview, print and PDF render.
export function buildOrderInvoiceHtml({
  order,
  restaurant,
  format = PdfPageFormat.a4,
}: {
  order: OrderModel;
  restaurant: RestaurantModel;
  format?: PdfPageFormat;
}): string {
  // A 58mm roll is 164pt wide and an 80mm one 227pt, against 420pt for the
  // narrowest sheet anyone prints on. Below this the sheet layout cannot fit
  // and the receipt layout is used instead.
  const narrow = format.availableWidth < 300;
  const gap = (n: number) => `<div style="height:${n}pt"></div>`;

  const body = [
    header(order, restaurant, narrow),
    gap(narrow ? 8 : 18),
    parties(order, restaurant, narrow),
    gap(narrow ? 8 : 18),
    items(order, narrow),
    gap(narrow ? 6 : 14),
    totals(order, narrow),
    gap(narrow ? 8 : 18),
    payment(order),
  ].join('');

  // RN: pdf's MultiPage footer "Page n of m" is drawn in the @page margin box,
  // which the print engine fills per page.
  const pageCss = narrow
    ? `@page { size: ${format.width}pt auto; margin: 8pt; }`
    : `@page { size: ${format.width}pt ${format.height}pt; margin: 28pt;
        @bottom-right { content: "Computer generated invoice  ·  Page " counter(page) " of " counter(pages);
          font-size: 8pt; color: #757575; font-family: Helvetica, Arial, sans-serif; } }`;

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(`Invoice ${order.displayId}`)}</title>
<meta name="author" content="${esc(restaurant.restaurantName)}" />
<style>
  ${pageCss}
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body { font-family: Helvetica, Arial, sans-serif; color: #000; ${narrow ? 'padding: 8pt;' : ''} }
  @media screen { body { padding: ${narrow ? 8 : 28}pt; } }
  .row { display: flex; flex-direction: row; }
  .between { justify-content: space-between; }
  .end { justify-content: flex-end; }
  .grow { flex: 1; }
  .center { text-align: center; }
  .small { padding-top: 2pt; font-size: 9pt; }
  .smallc { padding-top: 2pt; font-size: 8pt; text-align: center; }
  .hr { border-top: 0.8pt solid #000; height: 0; }
  table { border-collapse: collapse; width: 100%; font-size: 9pt; }
  th, td { border: 0.5pt solid #E0E0E0; padding: 0 5pt; }
  th { background: ${BRAND}; color: #fff; height: 22pt; font-weight: bold; }
  td { height: 20pt; }
</style></head>
<body>${body}</body></html>`;
}

// RN: the old brand purple is now the QuickSpicy brand colour.
const BRAND = '#E64100';

function header(order: OrderModel, restaurant: RestaurantModel, narrow: boolean): string {
  const address = sellerAddress(restaurant);
  const contactParts: string[] = [];
  if (restaurant.primaryContactNumber !== '') contactParts.push(restaurant.primaryContactNumber);
  else if (restaurant.ownerPhone !== '') contactParts.push(restaurant.ownerPhone);
  if (restaurant.ownerEmail !== '') contactParts.push(restaurant.ownerEmail);
  const contact = contactParts.join('  ·  ');
  const date = formatInvoiceDate(order.createdAt);

  // Stacked and centred on a roll: two columns side by side leave each about
  // 50pt, which is narrower than the outlet name.
  if (narrow) {
    return `<div style="text-align:center">
      <div style="font-size:12pt;font-weight:bold">${esc(restaurant.restaurantName)}</div>
      ${address !== '' ? smallCentred(address) : ''}
      ${contact !== '' ? smallCentred(contact) : ''}
      ${restaurant.gstNumber !== '' ? smallCentred(`GSTIN: ${restaurant.gstNumber}`) : ''}
      <div style="height:6pt"></div>
      <div style="font-size:10pt;font-weight:bold">TAX INVOICE</div>
      ${smallCentred(`Order ${order.displayId}`)}
      ${smallCentred(date)}
      <div style="height:6pt"></div>
      <div class="hr"></div>
    </div>`;
  }

  return `<div>
    <div class="row" style="align-items:flex-start">
      <div class="grow">
        <div style="font-size:18pt;font-weight:bold;color:${BRAND}">${esc(restaurant.restaurantName)}</div>
        ${restaurant.ownerName !== '' ? small(`Proprietor: ${restaurant.ownerName}`) : ''}
        ${address !== '' ? small(address) : ''}
        ${contact !== '' ? small(contact) : ''}
        ${restaurant.gstNumber !== '' ? small(`GSTIN: ${restaurant.gstNumber}`) : ''}
        ${restaurant.fssaiNumber !== '' ? small(`FSSAI: ${restaurant.fssaiNumber}`) : ''}
      </div>
      <div style="width:16pt"></div>
      <div style="text-align:right">
        <div style="font-size:16pt;font-weight:bold">TAX INVOICE</div>
        <div style="height:4pt"></div>
        ${small(`Order ${order.displayId}`)}
        ${small(date)}
      </div>
    </div>
    <div style="height:12pt"></div>
    <div style="border-top:1.2pt solid ${BRAND};height:0"></div>
  </div>`;
}

function parties(order: OrderModel, restaurant: RestaurantModel, narrow: boolean): string {
  const address = order.deliveryAddress;
  const customerLines: string[] = [order.customerName];
  if (address.recipientName !== '' && address.recipientName !== order.customerName) {
    customerLines.push(`Recipient: ${address.recipientName}`);
  }
  if (!address.isEmpty) customerLines.push(address.fullAddress);

  // On a roll the seller is already in the header, so only the customer is
  // repeated -- that is the half the delivery partner reads off the package.
  if (narrow) return block('Deliver to', customerLines);

  const seller = sellerAddress(restaurant);
  return `<div class="row" style="align-items:flex-start">
    <div class="grow">${block('Billed to', customerLines)}</div>
    <div style="width:20pt"></div>
    <div class="grow">${block('Supplied by', [restaurant.restaurantName, ...(seller !== '' ? [seller] : [])])}</div>
  </div>`;
}

function items(order: OrderModel, narrow: boolean): string {
  // A five-column table cannot survive ~108pt of usable width, so each line
  // becomes two rows: the name across the full width (free to wrap, which is
  // what keeps a long item name from being clipped), then qty x rate and the
  // line amount beneath it.
  if (narrow) {
    const lines = order.items
      .map(
        (item) => `<div style="font-size:8pt">${esc(itemLabel(item))}</div>
        <div class="row between">
          <div style="font-size:8pt;color:#616161">${esc(`${item.quantity} x ${rs(item.price)}`)}</div>
          <div style="font-size:8pt;font-weight:bold">${esc(rs(item.price * item.quantity))}</div>
        </div>
        <div style="height:4pt"></div>`,
      )
      .join('');
    return `<div><div class="hr"></div><div style="height:4pt"></div>${lines}<div class="hr"></div></div>`;
  }

  const rows = order.items
    .map(
      (item, i) => `<tr>
        <td style="text-align:left">${i + 1}</td>
        <td style="text-align:left">${esc(itemLabel(item))}</td>
        <td style="text-align:center">${item.quantity}</td>
        <td style="text-align:right">${esc(rs(item.price))}</td>
        <td style="text-align:right">${esc(rs(item.price * item.quantity))}</td>
      </tr>`,
    )
    .join('');
  return `<table>
    <colgroup>
      <col style="width:24pt" /><col style="width:55%" /><col style="width:38pt" /><col style="width:22%" /><col style="width:22%" />
    </colgroup>
    <thead><tr>
      <th style="text-align:left">#</th><th style="text-align:left">Item</th><th style="text-align:center">Qty</th>
      <th style="text-align:right">Rate</th><th style="text-align:right">Amount</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function itemLabel(item: OrderItemModel): string {
  const parts: string[] = [item.name];
  if (item.variantName !== '') parts.push(`(${item.variantName})`);
  if (item.addons.length > 0) parts.push(`+ ${item.addonsLabel}`);
  if (item.notes !== '') parts.push(`- ${item.notes}`);
  return parts.join(' ');
}

function totals(order: OrderModel, narrow: boolean): string {
  const p = order.pricing;
  const discountLabel = p.couponCode !== '' ? `Discount (${p.couponCode})` : 'Discount';
  // Item GST and the delivery fee's GST, shown as one tax line.
  const totalTax = p.tax + p.deliveryFeeGst;
  // The printed bill is the customer's (QA 240): it lists the delivery fee
  // and tip too, so its total is what the customer paid (order.total).
  const billTotal = Math.max(0, order.total);

  const rows = `<div>
    ${totalRow('Item total', rs(p.subtotal))}
    ${p.packagingFee > 0 ? totalRow('Packaging charges', rs(p.packagingFee)) : ''}
    ${p.deliveryFee > 0 ? totalRow('Delivery fee', rs(p.deliveryFee)) : ''}
    ${p.platformFee > 0 ? totalRow('Platform fee', rs(p.platformFee)) : ''}
    ${p.deliveryTip > 0 ? totalRow('Delivery tip', rs(p.deliveryTip)) : ''}
    ${totalTax > 0 ? totalRow('Taxes (GST)', rs(totalTax)) : ''}
    ${totalRow(discountLabel, p.discount > 0 ? `- ${rs(p.discount)}` : rs(0))}
    ${p.roundOff > 0 ? totalRow('Round off', `- ${rs(p.roundOff)}`) : ''}
    <div style="padding:6pt 0"><div style="border-top:1pt solid #BDBDBD;height:0"></div></div>
    ${totalRow('Total amount', rs(billTotal), { emphasis: true })}
  </div>`;

  // The fixed 240pt column is what clipped on a roll -- nearly twice the width
  // available. Full width there, unchanged on a sheet.
  if (narrow) return rows;
  return `<div class="row end"><div style="width:240pt">${rows}</div></div>`;
}

function payment(order: OrderModel): string {
  return block('Payment', [
    `Method: ${paymentMethodLabel(order.paymentMethod)}`,
    `Status: ${paymentStatusLabel(order.paymentStatus)}`,
    `Order status: ${orderStatusLabel(order.orderStatus)}`,
  ]);
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

function small(text: string): string {
  return `<div class="small">${esc(text)}</div>`;
}

function smallCentred(text: string): string {
  return `<div class="smallc">${esc(text)}</div>`;
}

function block(title: string, lines: string[]): string {
  const visible = lines.filter((l) => l.trim() !== '');
  return `<div>
    <div style="font-size:8pt;font-weight:bold;color:#757575;letter-spacing:.6pt">${esc(title.toUpperCase())}</div>
    <div style="height:3pt"></div>
    ${visible.map(small).join('')}
  </div>`;
}

function totalRow(label: string, value: string, { emphasis = false }: { emphasis?: boolean } = {}): string {
  const style = `font-size:${emphasis ? 11 : 9}pt;font-weight:${emphasis ? 'bold' : 'normal'}`;
  return `<div class="row between" style="padding:1.5pt 0">
    <div style="${style}">${esc(label)}</div><div style="${style}">${esc(value)}</div>
  </div>`;
}

function sellerAddress(r: RestaurantModel): string {
  if (r.formattedAddress.trim() !== '') return r.formattedAddress.trim();
  return [r.addressLine1, r.addressLine2, r.area, r.city, r.state, r.pincode]
    .map((e) => e.trim())
    .filter((e) => e !== '')
    .join(', ');
}

function paymentMethodLabel(method: string): string {
  switch (method) {
    case 'cash':
      return 'Cash on delivery';
    case 'razorpay':
      return 'Online (Razorpay)';
    case 'razorpay_qr':
      return 'Razorpay QR';
    case 'wallet':
      return 'Wallet';
    case '':
      return 'Not recorded';
    default:
      return method;
  }
}

function paymentStatusLabel(status: string): string {
  switch (status) {
    case 'cod_pending':
      return 'To be collected on delivery';
    case 'created':
      return 'Initiated';
    case 'authorized':
      return 'Authorised';
    case 'paid':
      return 'Paid';
    case 'failed':
      return 'Failed';
    case 'refunded':
      return 'Refunded';
    case 'pending_qr':
      return 'Awaiting QR payment';
    case '':
      return 'Not recorded';
    default:
      return status;
  }
}

function orderStatusLabel(status: string): string {
  switch (status) {
    case 'delivered':
      return 'Delivered';
    case 'cancelled_by_user':
      return 'Cancelled by customer';
    case 'cancelled_by_restaurant':
      return 'Cancelled by restaurant';
    case 'cancelled_by_admin':
      return 'Cancelled by admin';
    default:
      return status.replace(/_/g, ' ');
  }
}
