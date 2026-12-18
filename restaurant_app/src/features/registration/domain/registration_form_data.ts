import type { ImagePickerAsset } from 'expo-image-picker';

/** Dart `XFile` (image_picker) → the picked expo-image-picker asset. */
export type XFile = ImagePickerAsset;

const _emailRegex = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const _panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const _pincodeRegex = /^[1-9]\d{5}$/;
const _phoneRegex = /^[6-9]\d{9}$/;
const _nameRegex = /^[A-Za-z][A-Za-z .'-]*$/;
const _gstinRegex = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const _fssaiRegex = /^\d{14}$/;
const _accountRegex = /^\d{9,18}$/;
const _ifscRegex = /^[A-Z]{4}0[A-Z0-9]{6}$/;

function _todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Text fields that carry an inline error ([RegistrationFormData.fieldError]). */
export type RegistrationField =
  | 'restaurantName'
  | 'ownerName'
  | 'ownerEmail'
  | 'primaryContactNumber'
  | 'addressLine1'
  | 'area'
  | 'city'
  | 'state'
  | 'pincode'
  | 'panNumber'
  | 'nameOnPan'
  | 'gstNumber'
  | 'gstLegalName'
  | 'gstAddress'
  | 'fssaiNumber'
  | 'fssaiExpiry'
  | 'accountHolderName'
  | 'accountNumber'
  | 'confirmAccountNumber'
  | 'ifscCode';

/** React Native's multipart file part (`{ uri, name, type }`). */
interface MultipartFile {
  uri: string;
  name: string;
  type: string;
}

/**
 * Single mutable holder for everything collected across the 4-step
 * registration wizard. Owned by [RegistrationController] and mutated
 * in-place by the step widgets — see that controller for why this isn't a
 * `copyWith` immutable model.
 */
export class RegistrationFormData {
  // Step 1 — restaurant + owner
  restaurantName = '';
  pureVegRestaurant: boolean | null = null;
  ownerName = '';
  ownerEmail = '';
  ownerPhone = '';
  primaryContactNumber = '';

  // Step 2 — location
  addressLine1 = '';
  addressLine2 = '';
  area = '';
  city = '';
  state = '';
  pincode = '';
  landmark = '';
  formattedAddress = '';
  latitude: number | null = null;
  longitude: number | null = null;
  cuisines: string[] = [];
  openDays: string[] = [];
  openingTime = '09:00';
  closingTime = '22:00';
  estimatedDeliveryTime = 30;

  // Step 3 — documents
  profileImage: XFile | null = null;
  menuImages: XFile[] = [];
  panNumber = '';
  nameOnPan = '';
  panImage: XFile | null = null;
  gstRegistered = false;
  gstNumber = '';
  gstLegalName = '';
  gstAddress = '';
  gstImage: XFile | null = null;
  fssaiNumber = '';
  fssaiExpiry = '';
  fssaiImage: XFile | null = null;

  // Step 4 — bank
  accountHolderName = '';
  accountNumber = '';
  /** Re-typed account number; checked against [accountNumber], never sent. */
  confirmAccountNumber = '';
  ifscCode = '';
  accountType = 'savings';

  get isStep1Valid(): boolean {
    return this.missingFieldsForStep(0).length === 0;
  }

  get isStep2Valid(): boolean {
    return this.missingFieldsForStep(1).length === 0;
  }

  get isStep3Valid(): boolean {
    return this.missingFieldsForStep(2).length === 0;
  }

  get isStep4Valid(): boolean {
    return this.missingFieldsForStep(3).length === 0;
  }

  /**
   * Inline error for a field that has a value but a wrong one; null when the
   * field is empty (an empty required field is listed by [missingFieldsForStep]
   * instead, so the form doesn't open covered in red).
   */
  fieldError(field: RegistrationField): string | null {
    const raw = `${this[field] ?? ''}`;
    if (raw === '') return null;
    const v = raw.trim();
    switch (field) {
      case 'restaurantName':
        if (v === '') return "Restaurant name can't be blank";
        return /[A-Za-z]/.test(v) ? null : 'Enter a real restaurant name';
      case 'ownerName':
      case 'nameOnPan':
      case 'accountHolderName':
      case 'city':
      case 'state':
        if (v === '') return "This can't be blank";
        return _nameRegex.test(v) ? null : 'Use letters only (spaces, . and \' allowed)';
      case 'ownerEmail':
        return _emailRegex.test(v) ? null : 'Enter a valid email, e.g. owner@example.com';
      case 'primaryContactNumber':
        return _phoneRegex.test(v) ? null : 'Enter a valid 10-digit mobile number';
      case 'addressLine1':
        return v.length >= 3 ? null : 'Enter the full street address';
      case 'pincode':
        return _pincodeRegex.test(v) ? null : 'Enter a valid 6-digit pincode';
      case 'panNumber':
        return _panRegex.test(v.toUpperCase()) ? null : 'PAN must look like ABCDE1234F';
      case 'gstNumber':
        return _gstinRegex.test(v.toUpperCase()) ? null : 'GSTIN must be 15 characters, e.g. 22ABCDE1234F1Z5';
      case 'fssaiNumber':
        return _fssaiRegex.test(v) ? null : 'FSSAI licence number must be 14 digits';
      case 'fssaiExpiry':
        return v >= _todayIso() ? null : 'Expiry date must be today or later';
      case 'accountNumber':
        return _accountRegex.test(v) ? null : 'Account number must be 9 to 18 digits';
      case 'confirmAccountNumber':
        return v === this.accountNumber.trim() ? null : "Account numbers don't match";
      case 'ifscCode':
        return _ifscRegex.test(v.toUpperCase()) ? null : 'IFSC must look like SBIN0001234';
      default:
        return null;
    }
  }

  /**
   * Plain-English list of what's still missing or wrong on [step] (0-indexed)
   * — shown above the Next button so a disabled state is never a silent mystery.
   */
  missingFieldsForStep(step: number): string[] {
    const out: string[] = [];
    const need = (ok: boolean, label: string) => {
      if (!ok) out.push(label);
    };
    const filled = (f: RegistrationField) => `${this[f] ?? ''}`.trim() !== '';
    const check = (fields: RegistrationField[]) => {
      for (const f of fields) {
        const e = this.fieldError(f);
        if (e != null) out.push(e);
      }
    };
    switch (step) {
      case 0:
        need(filled('restaurantName'), 'Restaurant name');
        need(this.pureVegRestaurant != null, 'Pure veg selection (Yes/No)');
        need(filled('ownerName'), 'Owner full name');
        need(filled('ownerEmail'), 'Email address');
        check(['restaurantName', 'ownerName', 'ownerEmail', 'primaryContactNumber']);
        return out;
      case 1:
        need(this.latitude != null && this.longitude != null, 'Your location — tap the map or use "Use current location"');
        need(filled('addressLine1'), 'Address line 1');
        need(filled('area'), 'Area');
        need(filled('city'), 'City');
        need(filled('state'), 'State');
        need(filled('pincode'), 'Pincode');
        check(['addressLine1', 'city', 'state', 'pincode']);
        need(this.cuisines.length > 0, 'At least one cuisine');
        need(this.openDays.length > 0, 'At least one open day');
        need(this.openingTime !== this.closingTime, 'Opening and closing time cannot be the same');
        return out;
      case 2:
        need(this.profileImage != null, 'Restaurant logo photo');
        need(this.menuImages.length > 0, 'At least one menu photo');
        need(filled('panNumber'), 'PAN number');
        need(filled('nameOnPan'), 'Name on PAN');
        check(['panNumber', 'nameOnPan']);
        need(this.panImage != null, 'PAN card image');
        if (this.gstRegistered) {
          need(filled('gstNumber'), 'GST number (since GST is marked as registered)');
          check(['gstNumber']);
          need(filled('gstLegalName'), 'GST legal name');
          need(filled('gstAddress'), 'GST address');
          need(this.gstImage != null, 'GST certificate image (since GST is marked as registered)');
        }
        need(filled('fssaiNumber'), 'FSSAI number');
        need(filled('fssaiExpiry'), 'FSSAI expiry date');
        check(['fssaiNumber', 'fssaiExpiry']);
        need(this.fssaiImage != null, 'FSSAI license image');
        return out;
      case 3:
        need(filled('accountHolderName'), 'Account holder name');
        need(filled('accountNumber'), 'Account number');
        need(filled('confirmAccountNumber'), 'Re-enter account number');
        need(filled('ifscCode'), 'IFSC code');
        check(['accountHolderName', 'accountNumber', 'confirmAccountNumber', 'ifscCode']);
        return out;
      default:
        return [];
    }
  }

  // RN: no byte read needed — FormData streams the file from its uri.
  private _multipart(file: XFile): MultipartFile {
    const name = file.fileName ?? file.uri.split('/').pop() ?? 'image.jpg';
    return { uri: file.uri, name, type: file.mimeType ?? 'image/jpeg' };
  }

  async toFormData(): Promise<FormData> {
    const map: Record<string, string> = {
      restaurantName: this.restaurantName.trim(),
      ownerName: this.ownerName.trim(),
      ownerEmail: this.ownerEmail.trim(),
      ownerPhone: this.ownerPhone.trim(),
      primaryContactNumber:
        this.primaryContactNumber.trim() !== '' ? this.primaryContactNumber.trim() : this.ownerPhone.trim(),
      pureVegRestaurant: this.pureVegRestaurant === true ? 'true' : 'false',
      addressLine1: this.addressLine1.trim(),
      addressLine2: this.addressLine2.trim(),
      area: this.area.trim(),
      city: this.city.trim(),
      state: this.state.trim(),
      pincode: this.pincode.trim(),
      landmark: this.landmark.trim(),
      formattedAddress: this.formattedAddress.trim(),
      latitude: this.latitude?.toString() ?? '',
      longitude: this.longitude?.toString() ?? '',
      cuisines: this.cuisines.join(','),
      openDays: this.openDays.join(','),
      openingTime: this.openingTime,
      closingTime: this.closingTime,
      estimatedDeliveryTime: this.estimatedDeliveryTime.toString(),
      panNumber: this.panNumber.trim().toUpperCase(),
      nameOnPan: this.nameOnPan.trim(),
      gstRegistered: this.gstRegistered ? 'true' : 'false',
      gstNumber: this.gstNumber.trim(),
      gstLegalName: this.gstLegalName.trim(),
      gstAddress: this.gstAddress.trim(),
      fssaiNumber: this.fssaiNumber.trim(),
      fssaiExpiry: this.fssaiExpiry,
      accountNumber: this.accountNumber.trim(),
      ifscCode: this.ifscCode.trim().toUpperCase(),
      accountHolderName: this.accountHolderName.trim(),
      accountType: this.accountType,
    };

    const formData = new FormData();
    for (const [k, v] of Object.entries(map)) formData.append(k, v);
    // RN FormData accepts `{ uri, name, type }` file parts; the TS DOM type doesn't know that.
    const appendFile = (k: string, f: XFile) => formData.append(k, this._multipart(f) as unknown as Blob);
    if (this.profileImage != null) appendFile('profileImage', this.profileImage);
    if (this.panImage != null) appendFile('panImage', this.panImage);
    if (this.gstImage != null) appendFile('gstImage', this.gstImage);
    if (this.fssaiImage != null) appendFile('fssaiImage', this.fssaiImage);
    // Dio's ListFormat.multi: the same key repeated per file.
    for (const f of this.menuImages) appendFile('menuImages', f);

    return formData;
  }
}
