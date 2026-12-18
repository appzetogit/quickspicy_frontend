import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View, type TextInput as RNTextInput } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { showDialog, showModalBottomSheet, showSnackBar } from '../../../../ui/overlay';
import { usePopScope } from '../../../../ui/pop_scope';
import { useProviderRef } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';
import { indianPhone } from '../../../../core/utils/indian_phone';
import { ReferralTrackingService } from '../../../../core/services/referral_tracking_service';
import { dioProvider } from '../../../../core/network/dio_client';
import { tokenStorageProvider } from '../../../../core/storage/token_storage';
import { authControllerProvider, RegistrationExpiredError } from '../../application/auth_controller';

/** A picked image (Dart `File`). */
interface PickedFile {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
}

/**
 * Digits only, as the backend counts them: it validates `phone` with
 * `z.string().min(8)` and normalises with `replace(/\D/g, '').slice(-10)`.
 * A '+91 ' prefix or a stray space is therefore worth stripping here rather
 * than discovering as a 400.
 */
const digitsOf = (raw: string) => raw.replace(/\D/g, '');

/**
 * The same shapes `delivery.validator.js` enforces. Checked here so a
 * mistyped document number is reported against its own field, instead of
 * coming back as a bare 'Invalid PAN format' after the whole multipart
 * upload — photos included — has already gone over the wire.
 */
const panPattern = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
/** 12 digits (server rule); UIDAI never issues numbers starting 0 or 1. */
const aadhaarPattern = /^[2-9][0-9]{11}$/;
/**
 * Indian DL: state code + 2-digit RTO code + 11-12 more (e.g. MH1420110062821),
 * i.e. 2 letters + 13-14 alphanumerics — inside the server's 2 letters + 8-16.
 */
const licensePattern = /^[A-Z]{2}[0-9]{2}[0-9A-Z]{11,12}$/;
/** Indian registration: MH12AB1234 / DL3CAB1234, or Bharat series 22BH1234AB. */
const vehiclePattern = /^(?:[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$/;
const ifscPattern = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const accountPattern = /^[0-9]{9,18}$/;
const phonePattern = /^[6-9][0-9]{9}$/;
const namePattern = /^[A-Za-z][A-Za-z .'-]*$/;

const normLicense = (v: string) => v.trim().toUpperCase().replace(/[\s-]/g, '');
const normVehicle = (v: string) => v.trim().toUpperCase().replace(/[\s-]/g, '');

/** Per-field messages, used both live in the sheets and on submit. */
export const validators = {
  name: (v: string) =>
    v.trim().length === 0
      ? 'Enter your full name'
      : v.trim().length < 3 || v.trim().length > 100 || !namePattern.test(v.trim())
        ? 'Name should have at least 3 letters (no digits or symbols)'
        : null,
  phone: (v: string) => (phonePattern.test(digitsOf(v)) ? null : 'Enter a valid 10-digit mobile number'),
  city: (v: string) => (v.trim().length === 0 ? 'Enter your city' : null),
  aadhar: (v: string) =>
    aadhaarPattern.test(digitsOf(v)) ? null : 'Aadhaar must be 12 digits and cannot start with 0 or 1',
  pan: (v: string) => (panPattern.test(v.trim().toUpperCase()) ? null : 'PAN should look like ABCDE1234F'),
  license: (v: string) =>
    licensePattern.test(normLicense(v)) ? null : 'Licence should look like MH1420110062821',
  vehicleNumber: (v: string) => (vehiclePattern.test(normVehicle(v)) ? null : 'Vehicle number should look like MH12AB1234'),
  bankAccount: (v: string) => (accountPattern.test(v.trim()) ? null : 'Account number must be 9 to 18 digits'),
  bankIfsc: (v: string) => (ifscPattern.test(v.trim().toUpperCase()) ? null : 'IFSC should look like SBIN0001234'),
  bankHolder: (v: string) =>
    v.trim().length === 0
      ? 'Enter the account holder name'
      : v.trim().length > 100 || !namePattern.test(v.trim())
        ? 'Use letters only, as printed on your passbook'
        : null,
  bankConfirm: (confirm: string, account: string) =>
    confirm.trim().length === 0
      ? 'Re-enter the account number'
      : confirm.trim() !== account.trim()
        ? 'Account numbers do not match'
        : null,
};

type KycSection = 'personal' | 'aadhaar' | 'pan' | 'license' | 'vehicle' | 'bank' | 'selfie';

/** The first problem in each KYC section; a section missing from the result is complete. */
function kycErrors(
  f: Fields,
  photos: { aadhaar: boolean; pan: boolean; license: boolean; rc: boolean; selfie: boolean },
): Partial<Record<KycSection, string>> {
  const out: Partial<Record<KycSection, string>> = {};
  const first = (...errs: (string | null | false)[]) => errs.find((e): e is string => typeof e === 'string') ?? null;
  const put = (k: KycSection, e: string | null) => {
    if (e != null) out[k] = e;
  };
  put('personal', first(validators.name(f.name), validators.phone(f.phone), validators.city(f.city)));
  put('aadhaar', first(validators.aadhar(f.aadhar), !photos.aadhaar && 'Upload a photo of your Aadhaar card'));
  put('pan', first(validators.pan(f.pan), !photos.pan && 'Upload a photo of your PAN card'));
  put('license', first(validators.license(f.license), !photos.license && 'Upload a photo of your driving licence'));
  put('vehicle', first(validators.vehicleNumber(f.vehicleNumber), !photos.rc && 'Upload a photo of your vehicle RC'));
  put(
    'bank',
    first(
      validators.bankHolder(f.bankHolder),
      validators.bankAccount(f.bankAccount),
      validators.bankConfirm(f.bankAccountConfirm, f.bankAccount),
      validators.bankIfsc(f.bankIfsc),
    ),
  );
  put('selfie', photos.selfie ? null : 'Take a selfie to verify your identity');
  return out;
}

type FieldKey =
  | 'name'
  | 'phone'
  | 'email'
  | 'address'
  | 'city'
  | 'state'
  | 'vehicleName'
  | 'vehicleNumber'
  | 'license'
  | 'pan'
  | 'aadhar'
  | 'bankHolder'
  | 'bankAccount'
  | 'bankAccountConfirm'
  | 'bankIfsc'
  | 'referral';

type Fields = Record<FieldKey, string>;

type PhotoSlot = 'selfie' | 'aadhaar' | 'pan' | 'license' | 'rc';

/** What survives the process being killed while the camera is open. */
interface KycDraft {
  fields: Fields;
  photos: Partial<Record<PhotoSlot, PickedFile | null>>;
  /** The slot the camera / gallery was opened for, to claim its pending result. */
  pendingPick?: PhotoSlot | null;
}

const emptyFields: Fields = {
  name: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  state: '',
  vehicleName: '',
  vehicleNumber: '',
  license: '',
  pan: '',
  aadhar: '',
  bankHolder: '',
  bankAccount: '',
  bankAccountConfirm: '',
  bankIfsc: '',
  referral: '',
};

/** Flutter `TextInputFormatter` list → one sanitising function. */
type Formatter = (v: string) => string;
const allow = (re: RegExp): Formatter => (v) => (v.match(new RegExp(re.source, 'g')) ?? []).join('');
const limit = (n: number): Formatter => (v) => v.slice(0, n);
const digitsOnly: Formatter = (v) => v.replace(/\D/g, '');

export interface RegistrationScreenProps {
  phone?: string;
}

export function RegistrationScreen({ phone = '' }: RegistrationScreenProps) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();

  // Text controllers
  const [fields, setFieldsState] = useState<Fields>(emptyFields);
  const fieldsRef = useRef(fields);
  const setField = (k: FieldKey, v: string) => {
    fieldsRef.current = { ...fieldsRef.current, [k]: v };
    setFieldsState(fieldsRef.current);
  };

  const vehicleType = 'bike';

  // File uploads
  const [profilePhoto, setProfilePhoto] = useState<PickedFile | null>(null); // Selfie
  const [aadharPhoto, setAadharPhoto] = useState<PickedFile | null>(null);
  const [panPhoto, setPanPhoto] = useState<PickedFile | null>(null);
  const [licensePhoto, setLicensePhoto] = useState<PickedFile | null>(null);
  const [vehicleRcPhoto, setVehicleRcPhoto] = useState<PickedFile | null>(null);
  const photos: Record<PhotoSlot, PickedFile | null> = {
    selfie: profilePhoto,
    aadhaar: aadharPhoto,
    pan: panPhoto,
    license: licensePhoto,
    rc: vehicleRcPhoto,
  };
  const photoSetters: Record<PhotoSlot, (f: PickedFile | null) => void> = {
    selfie: setProfilePhoto,
    aadhaar: setAadharPhoto,
    pan: setPanPhoto,
    license: setLicensePhoto,
    rc: setVehicleRcPhoto,
  };

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  /** Inline card errors are only shown once the partner has tried to submit. */
  const [showErrors, setShowErrorsState] = useState(false);
  const showErrorsRef = useRef(false);
  const setShowErrors = (v: boolean) => {
    showErrorsRef.current = v;
    setShowErrorsState(v);
  };

  const mounted = useRef(true);

  /** Nothing is saved until the stored draft has been read back, or it would be overwritten with blanks. */
  const draftLoaded = useRef(false);
  const saveDraft = (pendingPick: PhotoSlot | null = null) => {
    const draft: KycDraft = { fields: fieldsRef.current, photos, pendingPick };
    return ref.read(tokenStorageProvider).saveKycDraft(JSON.stringify(draft)).catch(() => {});
  };

  useEffect(() => {
    mounted.current = true;
    void (async () => {
      await restoreDraft();
      draftLoaded.current = true;
      void loadReferralCode();
      void restorePhone();
    })();
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (draftLoaded.current) void saveDraft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields, profilePhoto, aadharPhoto, panPhoto, licensePhoto, vehicleRcPhoto]);

  /**
   * Android often kills the app while the camera is open; the relaunch comes
   * back here (see AuthController.checkAuthStatus) and this puts back what was
   * typed and picked, plus the photo that was being taken when it happened.
   */
  const restoreDraft = async () => {
    try {
      const raw = await ref.read(tokenStorageProvider).getKycDraft();
      if (raw == null || !mounted.current) return;
      const draft = JSON.parse(raw) as KycDraft;
      fieldsRef.current = { ...emptyFields, ...draft.fields };
      setFieldsState(fieldsRef.current);
      for (const slot of Object.keys(photoSetters) as PhotoSlot[]) {
        if (draft.photos?.[slot] != null) photoSetters[slot](draft.photos[slot]!);
      }
      if (draft.pendingPick != null && draft.pendingPick in photoSetters) {
        const pending = (await ImagePicker.getPendingResultAsync())[0];
        if (pending != null && 'canceled' in pending && !pending.canceled && pending.assets[0] != null) {
          const a = pending.assets[0];
          photoSetters[draft.pendingPick]({ uri: a.uri, fileName: a.fileName, mimeType: a.mimeType });
        }
      }
    } catch {
      // A corrupt draft just means starting the form again.
    }
  };

  /**
   * Recovers the verified number from, in order: the route extra, the live
   * auth state, and the copy persisted at verify-otp.
   *
   * Only the first two existed before. Neither survives the process being
   * killed during the KYC photo steps, and the screen then POSTed an empty
   * `phone` — the backend replied "Phone must be at least 8 digits" and the
   * partner had no field to correct, because the phone input is never built.
   */
  const restorePhone = async () => {
    // Last 10 digits, as the backend normalises: a '+91'-prefixed copy would
    // otherwise fail the 10-digit check on a number the partner never typed.
    const fromRoute = digitsOf(phone).slice(-10);
    if (fromRoute.length > 0) {
      setField('phone', fromRoute);
      return;
    }
    const resolved = await ref.read(authControllerProvider.notifier).pendingRegistrationPhone();
    if (!mounted.current) return;
    setField('phone', digitsOf(resolved).slice(-10));
  };

  const loadReferralCode = async () => {
    const code = await ReferralTrackingService.getReferralCode();
    if (code != null && code.length > 0 && mounted.current) {
      setField('referral', code);
    }
  };

  /** With no [source], asks: take a photo or choose from the gallery. The selfie passes camera + front. */
  const pickImage = async (
    slot: PhotoSlot,
    onPicked: (f: PickedFile) => void,
    { source, front = false }: { source?: 'gallery' | 'camera'; front?: boolean } = {},
  ) => {
    const chosen =
      source ??
      (await showModalBottomSheet<'gallery' | 'camera'>({
        builder: (close) => (
          <View style={{ paddingBottom: insets.bottom + 8, paddingTop: 8 }}>
            <PhotoSourceTile icon="photo_camera_outlined" title="Take a photo" onTap={() => close('camera')} />
            <PhotoSourceTile icon="photo_library_outlined" title="Choose from gallery" onTap={() => close('gallery')} />
          </View>
        ),
      }));
    if (chosen == null) return;
    await saveDraft(slot);
    // RN: expo-image-picker has no maxWidth; quality 0.8 matches imageQuality: 80.
    let res: ImagePicker.ImagePickerResult;
    if (chosen === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
      res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        cameraType: front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
      });
    } else {
      res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    }
    void saveDraft();
    const picked = res.canceled ? null : res.assets[0];
    if (picked != null) {
      onPicked({ uri: picked.uri, fileName: picked.fileName, mimeType: picked.mimeType });
    }
  };

  const f = fields;
  const errors = kycErrors(f, {
    aadhaar: aadharPhoto != null,
    pan: panPhoto != null,
    license: licensePhoto != null,
    rc: vehicleRcPhoto != null,
    selfie: profilePhoto != null,
  });
  const docSections: KycSection[] = ['aadhaar', 'pan', 'license', 'vehicle', 'bank', 'selfie'];
  const completedCount = docSections.filter((k) => errors[k] == null).length;
  const cardError = (k: KycSection) => (showErrors ? (errors[k] ?? null) : null);
  const scrollRef = useRef<ScrollView>(null);
  const cardY = useRef<Partial<Record<KycSection, number>>>({});
  const trackY = (k: KycSection) => (e: { nativeEvent: { layout: { y: number } } }) => {
    cardY.current[k] = e.nativeEvent.layout.y;
  };

  const submit = async () => {
    const c = fieldsRef.current;
    setShowErrors(true);

    const errorCount = Object.keys(errors).length;
    if (errorCount > 0) {
      setErrorText(
        errors.personal != null
          ? errors.personal
          : `Please complete the ${errorCount} highlighted item${errorCount > 1 ? 's' : ''} above.`,
      );
      const firstBad = Object.keys(errors)[0] as KycSection;
      scrollRef.current?.scrollTo({ y: Math.max(0, (cardY.current[firstBad] ?? 0) - h(12)), animated: true });
      if (errors.personal != null) showPersonalDetailsModal();
      return;
    }

    const phoneDigits = digitsOf(c.phone);
    const pan = c.pan.trim().toUpperCase();
    const aadhaar = digitsOf(c.aadhar);
    const license = normLicense(c.license);
    const email = c.email.trim();

    setIsSubmitting(true);
    setErrorText(null);

    try {
      const vehicleNumber = normVehicle(c.vehicleNumber);
      const address = c.address.trim();
      const city = c.city.trim();
      const stateName = c.state.trim();
      const vehicleName = c.vehicleName.trim();

      const map: Record<string, string> = {
        // No 'Partner' fallback: submit() already refuses an empty name, so
        // the only thing a default could do is write a made-up one.
        name: c.name.trim(),
        phone: phoneDigits,
        countryCode: '+91',
        ...(email.length > 0 ? { email } : {}),
        ...(address.length > 0 ? { address } : {}),
        ...(city.length > 0 ? { city } : {}),
        ...(stateName.length > 0 ? { state: stateName } : {}),
        vehicleType,
        ...(vehicleName.length > 0 ? { vehicleName } : {}),
        ...(vehicleNumber.length > 0 ? { vehicleNumber } : {}),
        ...(license.length > 0 ? { drivingLicenseNumber: license } : {}),
        ...(pan.length > 0 ? { panNumber: pan } : {}),
        ...(aadhaar.length > 0 ? { aadharNumber: aadhaar } : {}),
        // The Bank Account step. These were collected on screen and never
        // sent, so Bank Details came up empty after KYC.
        ...(c.bankHolder.trim().length > 0 ? { bankAccountHolderName: c.bankHolder.trim() } : {}),
        ...(c.bankAccount.trim().length > 0 ? { bankAccountNumber: c.bankAccount.trim() } : {}),
        ...(c.bankIfsc.trim().length > 0 ? { bankIfscCode: c.bankIfsc.trim().toUpperCase() } : {}),
        ...(c.referral.trim().length > 0 ? { ref: c.referral.trim() } : {}),
        platform: 'mobile',
      };

      const formData = new FormData();
      for (const [k, v] of Object.entries(map)) formData.append(k, v);

      // RN: picker URIs point at files the picker just wrote, so the Dart
      // `exists()` checks have nothing to guard against.
      const files: [string, PickedFile | null][] = [
        ['profilePhoto', profilePhoto],
        ['aadharPhoto', aadharPhoto],
        ['panPhoto', panPhoto],
        ['drivingLicensePhoto', licensePhoto],
        // Not stored by the backend yet (see report) unless the admin adds a
        // `vehicleRcPhoto` registration document; sent so it lands once it is.
        ['vehicleRcPhoto', vehicleRcPhoto],
      ];
      for (const [k, file] of files) {
        if (file == null) continue;
        formData.append(k, {
          uri: file.uri,
          name: file.fileName ?? file.uri.split('/').pop() ?? `${k}.jpg`,
          type: file.mimeType ?? 'image/jpeg',
        } as any);
      }

      const result = await ref.read(authControllerProvider.notifier).register(formData);

      if (!mounted.current) return;

      result.when({
        success: () => {},
        failure: (error) => {
          if (error instanceof RegistrationExpiredError) {
            // Nothing on this screen can fix it: re-verify the number by OTP.
            showSnackBar({ message: error.message });
            ref.read(authControllerProvider.notifier).resetToUnauthenticated();
            router.go('/phone-login');
            return;
          }
          setErrorText(error.message);
        },
      });
    } catch (e) {
      if (mounted.current) setErrorText(`Submission error: ${String(e)}`);
    } finally {
      if (mounted.current) setIsSubmitting(false);
    }
  };

  /**
   * Per-document keyboard, formatters and validation.
   *
   * "Save & Continue" used to just close the sheet, so a half-typed or wrong
   * number (or a missing photo) was only reported on the card after Submit.
   * It now shows every field's error, focuses the first bad one, and only
   * closes once the field and the photo are good.
   */
  type DocSheetOptions = {
    title: string;
    labelText: string;
    field: FieldKey;
    slot: PhotoSlot;
    keyboardType?: 'number-pad' | 'default';
    inputFormatters?: Formatter[];
    validator: (value: string) => string | null;
    photoError: string;
  };

  const showDocumentUploadModal = (opts: DocSheetOptions) => {
    void showModalBottomSheet({
      isScrollControlled: true,
      backgroundColor: Colors.white,
      borderRadius: r(20),
      builder: (close) => <DocSheet close={close} {...opts} />,
    });
  };

  function DocSheet({
    close,
    title,
    labelText,
    field,
    slot,
    keyboardType,
    inputFormatters,
    validator,
    photoError,
  }: DocSheetOptions & { close: () => void }) {
    const [tried, setTried] = useState(false);
    const input = useRef<RNTextInput>(null);
    const photo = photos[slot];
    const photoErr = tried && photo == null ? photoError : null;
    return (
      <View style={{ paddingBottom: h(20), paddingLeft: w(20), paddingRight: w(20), paddingTop: h(20) }}>
        <SheetHeader title={title} close={close} />
        <View style={{ height: h(12) }} />
        <ControllerField
          inputRef={input}
          initial={fieldsRef.current[field]}
          onChanged={(v) => setField(field, v)}
          labelText={labelText}
          keyboardType={keyboardType}
          formatters={inputFormatters}
          autoCapitalize="characters"
          // Only complain once something has been typed (or a save/submit was
          // attempted) — an empty field is "not filled in yet", not "wrong".
          errorFor={(t) => (t.trim().length > 0 || tried || showErrorsRef.current ? validator(t.trim()) : null)}
        />
        <View style={{ height: h(16) }} />
        <Text style={{ fontSize: sp(14), fontWeight: '600', color: AppColors.lightTextPrimary }}>Document Photo *</Text>
        <View style={{ height: h(8) }} />
        <Pressable
          onPress={() =>
            void pickImage(slot, (file) => {
              photoSetters[slot](file);
              close();
            })
          }
          style={{
            width: '100%',
            height: h(120),
            backgroundColor: '#F8FAFC',
            borderRadius: r(12),
            borderWidth: photoErr != null ? 2 : 1,
            borderColor: photoErr != null ? AppColors.error : AppColors.lightBorder,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {photo != null ? (
            <Image source={{ uri: photo.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          ) : (
            <>
              <Icon name="cloud_upload_outlined" size={sp(32)} color={AppColors.primary} />
              <View style={{ height: h(6) }} />
              <Text style={{ fontSize: sp(13), fontWeight: '600', color: AppColors.primary }}>
                Tap to upload document photo
              </Text>
            </>
          )}
        </Pressable>
        {photoErr != null && <FieldError text={photoErr} />}
        <View style={{ height: h(20) }} />
        <SheetButton
          label="Save & Continue"
          onPress={() => {
            setTried(true);
            const bad = validator(fieldsRef.current[field].trim()) != null;
            if (bad) input.current?.focus();
            else if (photo != null) close();
          }}
        />
      </View>
    );
  }

  const showBankModal = () => {
    void showModalBottomSheet({
      isScrollControlled: true,
      backgroundColor: Colors.white,
      borderRadius: r(20),
      builder: (close) => <BankSheet close={close} />,
    });
  };

  /** Own component so the confirm field re-validates as the account number changes. */
  function BankSheet({ close }: { close: () => void }) {
    const [account, setAccount] = useState(fieldsRef.current.bankAccount);
    const [tried, setTried] = useState(false);
    const refs = {
      holder: useRef<RNTextInput>(null),
      account: useRef<RNTextInput>(null),
      confirm: useRef<RNTextInput>(null),
      ifsc: useRef<RNTextInput>(null),
    };
    const live = (t: string, e: string | null) => (t.length > 0 || tried || showErrorsRef.current ? e : null);
    const save = () => {
      setTried(true);
      const c = fieldsRef.current;
      const checks: [string | null, React.RefObject<RNTextInput | null>][] = [
        [validators.bankHolder(c.bankHolder), refs.holder],
        [validators.bankAccount(c.bankAccount), refs.account],
        [validators.bankConfirm(c.bankAccountConfirm, c.bankAccount), refs.confirm],
        [validators.bankIfsc(c.bankIfsc), refs.ifsc],
      ];
      const bad = checks.find(([e]) => e != null);
      if (bad == null) close();
      else bad[1].current?.focus();
    };
    return (
      <View style={{ paddingBottom: h(20), paddingLeft: w(20), paddingRight: w(20), paddingTop: h(20) }}>
        <SheetHeader title="Bank Account" close={close} />
        <View style={{ height: h(12) }} />
        <ControllerField
          inputRef={refs.holder}
          initial={fieldsRef.current.bankHolder}
          onChanged={(v) => setField('bankHolder', v)}
          labelText="Account Holder Name *"
          autoCapitalize="words"
          errorFor={(t) => live(t, validators.bankHolder(t))}
        />
        <View style={{ height: h(12) }} />
        <ControllerField
          inputRef={refs.account}
          initial={account}
          onChanged={(v) => {
            setField('bankAccount', v);
            setAccount(v);
          }}
          labelText="Account Number *"
          keyboardType="number-pad"
          formatters={[digitsOnly, limit(18)]}
          errorFor={(t) => live(t, validators.bankAccount(t))}
        />
        <View style={{ height: h(12) }} />
        <ControllerField
          inputRef={refs.confirm}
          initial={fieldsRef.current.bankAccountConfirm}
          onChanged={(v) => setField('bankAccountConfirm', v)}
          labelText="Confirm Account Number *"
          keyboardType="number-pad"
          formatters={[digitsOnly, limit(18)]}
          errorFor={(t) => live(t, validators.bankConfirm(t, account))}
        />
        <View style={{ height: h(12) }} />
        <ControllerField
          inputRef={refs.ifsc}
          initial={fieldsRef.current.bankIfsc}
          onChanged={(v) => setField('bankIfsc', v)}
          labelText="IFSC Code * (e.g. SBIN0001234)"
          autoCapitalize="characters"
          formatters={[allow(/[a-zA-Z0-9]/), (v) => v.toUpperCase(), limit(11)]}
          errorFor={(t) => live(t, validators.bankIfsc(t))}
        />
        <View style={{ height: h(20) }} />
        <SheetButton label="Save & Continue" onPress={save} />
      </View>
    );
  }

  const showPersonalDetailsModal = () => {
    void showModalBottomSheet({
      isScrollControlled: true,
      backgroundColor: Colors.white,
      borderRadius: r(20),
      builder: (close) => <PersonalSheet close={close} />,
    });
  };

  function PersonalSheet({ close }: { close: () => void }) {
    const [tried, setTried] = useState(false);
    const refs = {
      name: useRef<RNTextInput>(null),
      phone: useRef<RNTextInput>(null),
      city: useRef<RNTextInput>(null),
    };
    const live = (t: string, e: string | null) => (t.length > 0 || tried || showErrorsRef.current ? e : null);
    const save = () => {
      setTried(true);
      const c = fieldsRef.current;
      const checks: [string | null, React.RefObject<RNTextInput | null>][] = [
        [validators.name(c.name), refs.name],
        [validators.phone(c.phone), refs.phone],
        [validators.city(c.city), refs.city],
      ];
      const bad = checks.find(([e]) => e != null);
      if (bad == null) close();
      else bad[1].current?.focus();
    };
    return (
      <View style={{ paddingBottom: h(20), paddingLeft: w(20), paddingRight: w(20), paddingTop: h(20) }}>
        <SheetHeader title="Personal Details" close={close} />
        <View style={{ height: h(12) }} />
        <ControllerField
          inputRef={refs.name}
          initial={fieldsRef.current.name}
          onChanged={(v) => setField('name', v)}
          labelText="Full Name *"
          autoCapitalize="words"
          errorFor={(t) => live(t, validators.name(t))}
        />
        <View style={{ height: h(12) }} />
        {/* The verified number, shown so it can be seen and corrected. It
            was collected at OTP and then only ever held in a controller with
            no field attached, so when it went missing there was no way to
            put it back. */}
        <ControllerField
          inputRef={refs.phone}
          initial={fieldsRef.current.phone}
          onChanged={(v) => setField('phone', v)}
          labelText="Phone Number *"
          prefixText="+91 "
          keyboardType="phone-pad"
          formatters={[digitsOnly, limit(10)]}
          errorFor={(t) => live(t, validators.phone(t))}
        />
        <View style={{ height: h(12) }} />
        <ControllerField
          inputRef={refs.city}
          initial={fieldsRef.current.city}
          onChanged={(v) => setField('city', v)}
          labelText="City *"
          autoCapitalize="words"
          errorFor={(t) => (tried || showErrorsRef.current ? validators.city(t) : null)}
        />
        <View style={{ height: h(20) }} />
        <SheetButton label="Save Details" onPress={save} />
      </View>
    );
  }

  /**
   * Back out of KYC to the phone-number screen.
   *
   * The screen is reached by the router redirecting an unregistered number
   * here, so there is no route underneath to pop — the arrow used to do
   * nothing, and the redirect would put the rider straight back anyway.
   * Leaving means dropping that state. Nothing is on the server yet (no
   * account, no session), so it only has to be confirmed because whatever
   * was filled in here is not kept.
   */
  const leaveRegistration = async () => {
    const leave = await showDialog<boolean>({
      builder: (close) => (
        <View>
          <Text style={{ fontSize: 24, fontWeight: '400', marginBottom: 16 }}>Leave KYC?</Text>
          <Text style={{ fontSize: 14, color: Colors.grey700 }}>
            The details and documents you have added here will not be saved.
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 24, gap: 8 }}>
            <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
              <Text style={{ fontSize: 14, fontWeight: '500', color: AppColors.primary }}>Stay</Text>
            </Pressable>
            <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
              <Text style={{ fontSize: 14, fontWeight: '500', color: AppColors.primary }}>Leave</Text>
            </Pressable>
          </View>
        </View>
      ),
    });
    if (leave !== true || !mounted.current) return;
    ref.read(authControllerProvider.notifier).resetToUnauthenticated();
    // `/register` is one of the routes a signed-out user may stay on, so the
    // router will not move them off it by itself.
    router.go('/phone-login');
  };

  usePopScope({
    canPop: false,
    onPopInvoked: (didPop) => {
      if (!didPop) void leaveRegistration();
    },
  });

  /**
   * Contact details for help with KYC, from the admin panel's business
   * settings — the same public source the customer app uses. Only what the
   * admin has filled in is offered; nothing is invented to fill a gap.
   */
  const supportContacts = async (): Promise<Record<string, string>> => {
    const response = await ref.read(dioProvider).get('/food/admin/business-settings/public');
    const isMap = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null;
    const body = response.data;
    const data = isMap(body) ? (body['data'] ?? body) : {};
    const settings = isMap(data) ? (data['businessSettings'] ?? data) : {};
    if (!isMap(settings)) return {};

    const email = String(settings['email'] ?? '').trim();
    const phoneField = settings['phone'];
    const number = isMap(phoneField)
      ? String(phoneField['number'] ?? '').trim()
      : String(settings['phoneNumber'] ?? '').trim();
    const code = isMap(phoneField)
      ? String(phoneField['countryCode'] ?? '').trim()
      : String(settings['phoneCountryCode'] ?? '').trim();

    return {
      ...(email.length > 0 ? { email } : {}),
      ...(number.length > 0 ? { phone: `${code}${number}` } : {}),
    };
  };

  const showHelp = async () => {
    const future = supportContacts();
    await showModalBottomSheet<void>({
      backgroundColor: Colors.white,
      borderRadius: r(20),
      builder: () => <HelpSheet future={future} />,
    });
  };

  const tealPrimary = AppColors.primary;
  const tealBgLight = AppColors.primaryLight;
  const darkText = AppColors.lightTextPrimary;
  const subtitleColor = AppColors.lightTextSecondary;
  const borderColor = AppColors.lightBorder;

  return (
    <View style={{ flex: 1, backgroundColor: '#F8FAFC', paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={{ height: h(10) }} />

      {/* 1. TOP BAR HEADER */}
      <View style={{ paddingHorizontal: w(16), flexDirection: 'row', alignItems: 'center' }}>
        {/* Back Circle Button */}
        <Pressable
          onPress={() => void leaveRegistration()}
          style={{
            padding: r(8),
            backgroundColor: Colors.white,
            borderRadius: 999,
            borderWidth: 1,
            borderColor,
          }}
        >
          <Icon name="arrow_back_rounded" size={sp(20)} color={darkText} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ fontSize: sp(18), fontWeight: '800', color: darkText }}>KYC Verification</Text>
          <View style={{ height: h(2) }} />
          <Text style={{ fontSize: sp(12), fontWeight: '500', color: subtitleColor }}>
            Complete your KYC to start delivering
          </Text>
        </View>
        {/* Help Pill Button */}
        <Pressable
          onPress={() => void showHelp()}
          style={{
            paddingHorizontal: w(10),
            paddingVertical: h(6),
            backgroundColor: Colors.white,
            borderRadius: r(20),
            borderWidth: 1,
            borderColor,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <Icon name="help_outline_rounded" size={sp(16)} color={tealPrimary} />
          <View style={{ width: w(4) }} />
          <Text style={{ fontSize: sp(13), fontWeight: '600', color: tealPrimary }}>Help</Text>
        </Pressable>
      </View>

      <View style={{ height: h(14) }} />

      {/* SCROLLABLE CONTENT AREA */}
      <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: w(16) }}>
        {/* 2. HERO PROGRESS CARD */}
        <View
          style={{
            padding: r(16),
            backgroundColor: tealBgLight,
            borderRadius: r(16),
            borderWidth: 1,
            borderColor: withAlpha(tealPrimary, 0.18),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          {/* Hero Graphic */}
          <View
            style={{
              width: w(90),
              height: h(75),
              backgroundColor: Colors.white,
              borderRadius: r(12),
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="assignment_turned_in_rounded" size={sp(44)} color={tealPrimary} />
            <View style={{ position: 'absolute', right: 4, bottom: 4 }}>
              <Icon name="two_wheeler_rounded" size={sp(28)} color={tealPrimary} />
            </View>
          </View>
          <View style={{ width: w(14) }} />

          {/* Hero Text & Progress */}
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: sp(14), fontWeight: '800', color: darkText }}>Your Documents, Your Safety</Text>
            <View style={{ height: h(4) }} />
            <Text style={{ fontSize: sp(11), fontWeight: '400', color: subtitleColor, lineHeight: sp(11) * 1.3 }}>
              Verify your documents to ensure a safe and trusted delivery experience.
            </Text>
            <View style={{ height: h(10) }} />
            <View style={{ height: h(6), borderRadius: r(4), backgroundColor: Colors.white, overflow: 'hidden' }}>
              <View style={{ width: `${(completedCount / 6) * 100}%`, height: '100%', backgroundColor: tealPrimary }} />
            </View>
            <View style={{ height: h(6) }} />
            <Text style={{ fontSize: sp(12), fontWeight: '700', color: tealPrimary }}>
              {completedCount} of 6 Completed
            </Text>
          </View>
        </View>

        <View style={{ height: h(14) }} />

        {/* 3. DOCUMENT VERIFICATION LIST CARDS */}
        <KycDocumentCard
          icon="person_outline_rounded"
          iconColor={tealPrimary}
          title="Personal Details"
          subtitle={f.name.trim().length > 0 ? `${f.name.trim()} · +91 ${digitsOf(f.phone)}` : 'Name, phone and city'}
          isUploaded={errors.personal == null}
          error={cardError('personal')}
          onLayout={trackY('personal')}
          buttonLabel="Add Now"
          onTap={showPersonalDetailsModal}
        />

        <View style={{ height: h(10) }} />

        <KycDocumentCard
          icon="fingerprint_rounded"
          iconColor={AppColors.primary}
          title="Aadhaar Card"
          subtitle="Upload front & back side"
          isUploaded={errors.aadhaar == null}
          error={cardError('aadhaar')}
          onLayout={trackY('aadhaar')}
          onTap={() =>
            showDocumentUploadModal({
              title: 'Aadhaar Card',
              labelText: 'Aadhaar Number (12 digits)',
              field: 'aadhar',
              slot: 'aadhaar',
              photoError: 'Upload a photo of your Aadhaar card',
              keyboardType: 'number-pad',
              inputFormatters: [digitsOnly, limit(12)],
              validator: validators.aadhar,
            })
          }
        />

        <View style={{ height: h(10) }} />

        <KycDocumentCard
          icon="credit_card_rounded"
          iconColor={tealPrimary}
          title="PAN Card"
          subtitle="Upload PAN card"
          isUploaded={errors.pan == null}
          error={cardError('pan')}
          onLayout={trackY('pan')}
          onTap={() =>
            showDocumentUploadModal({
              title: 'PAN Card',
              labelText: 'PAN Number (e.g. ABCDE1234F)',
              field: 'pan',
              slot: 'pan',
              photoError: 'Upload a photo of your PAN card',
              inputFormatters: [allow(/[a-zA-Z0-9]/), limit(10)],
              validator: validators.pan,
            })
          }
        />

        <View style={{ height: h(10) }} />

        <KycDocumentCard
          icon="badge_outlined"
          iconColor={tealPrimary}
          title="Driving Licence"
          subtitle="Upload driving licence"
          isUploaded={errors.license == null}
          error={cardError('license')}
          onLayout={trackY('license')}
          onTap={() =>
            showDocumentUploadModal({
              title: 'Driving Licence',
              labelText: 'Driving Licence Number (e.g. MH1420110062821)',
              field: 'license',
              slot: 'license',
              photoError: 'Upload a photo of your driving licence',
              inputFormatters: [allow(/[a-zA-Z0-9 -]/), limit(20)],
              validator: validators.license,
            })
          }
        />

        <View style={{ height: h(10) }} />

        <KycDocumentCard
          icon="article_outlined"
          iconColor={tealPrimary}
          title="Vehicle RC"
          subtitle="Upload vehicle registration certificate"
          isUploaded={errors.vehicle == null}
          error={cardError('vehicle')}
          onLayout={trackY('vehicle')}
          onTap={() =>
            showDocumentUploadModal({
              title: 'Vehicle RC',
              labelText: 'Vehicle Number (e.g. MH12AB1234)',
              field: 'vehicleNumber',
              slot: 'rc',
              photoError: 'Upload a photo of your vehicle RC',
              inputFormatters: [allow(/[a-zA-Z0-9 -]/), limit(13)],
              validator: validators.vehicleNumber,
            })
          }
        />

        <View style={{ height: h(10) }} />

        <KycDocumentCard
          icon="account_balance_outlined"
          iconColor={tealPrimary}
          title="Bank Account"
          subtitle="Add bank account details"
          isUploaded={errors.bank == null}
          error={cardError('bank')}
          onLayout={trackY('bank')}
          buttonLabel="Add Now"
          onTap={showBankModal}
        />

        <View style={{ height: h(10) }} />

        <KycDocumentCard
          icon="face_retouching_natural_rounded"
          iconColor={tealPrimary}
          title="Selfie Verification"
          subtitle="Take a selfie to verify your identity"
          isUploaded={profilePhoto != null}
          error={cardError('selfie')}
          onLayout={trackY('selfie')}
          buttonLabel="Verify"
          onTap={() => void pickImage('selfie', (file) => setProfilePhoto(file), { source: 'camera', front: true })}
        />

        <View style={{ height: h(14) }} />

        {/* 4. 100% SECURE & CONFIDENTIAL BANNER */}
        <View
          style={{
            paddingHorizontal: w(14),
            paddingVertical: h(12),
            backgroundColor: tealBgLight,
            borderRadius: r(14),
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View>
            <Icon name="shield_rounded" size={sp(32)} color={tealPrimary} />
            <View
              style={{
                position: 'absolute',
                right: 0,
                bottom: 0,
                padding: r(2),
                backgroundColor: Colors.white,
                borderRadius: 999,
              }}
            >
              <Icon name="lock_rounded" size={sp(12)} color={tealPrimary} />
            </View>
          </View>
          <View style={{ width: w(10) }} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: sp(13), fontWeight: '700', color: darkText }}>100% Secure & Confidential</Text>
            <View style={{ height: h(2) }} />
            <Text style={{ fontSize: sp(11), fontWeight: '400', color: subtitleColor }}>
              Your data is encrypted and safe with us.
            </Text>
          </View>
        </View>

        {errorText != null && (
          <>
            <View style={{ height: h(12) }} />
            <Text style={{ color: Colors.redAccent, fontSize: sp(13) }}>{errorText}</Text>
          </>
        )}

        <View style={{ height: h(16) }} />
      </ScrollView>

      {/* 5. BOTTOM SUBMIT KYC BUTTON */}
      <View style={{ padding: r(16) }}>
        <Pressable
          onPress={isSubmitting ? undefined : () => void submit()}
          disabled={isSubmitting}
          style={{
            width: '100%',
            height: h(50),
            backgroundColor: isSubmitting ? withAlpha(Colors.black, 0.12) : tealPrimary,
            borderRadius: r(12),
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {isSubmitting ? (
            <ActivityIndicator color={Colors.white} style={{ width: w(22), height: h(22) }} />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ fontSize: sp(16), fontWeight: '700', color: Colors.white }}>Submit KYC</Text>
              <View style={{ width: w(8) }} />
              <Icon name="arrow_forward_rounded" size={sp(20)} color={Colors.white} />
            </View>
          )}
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Outlined Material TextField bound to one of the screen's controllers. Owns
 * its text while the sheet is open (the sheet lives outside the screen's tree)
 * and writes every change back.
 */
function ControllerField({
  initial,
  onChanged,
  labelText,
  prefixText,
  keyboardType,
  formatters,
  autoCapitalize,
  errorFor,
  inputRef,
}: {
  inputRef?: React.Ref<RNTextInput>;
  initial: string;
  onChanged: (v: string) => void;
  labelText: string;
  prefixText?: string;
  keyboardType?: 'number-pad' | 'phone-pad' | 'default';
  formatters?: Formatter[];
  autoCapitalize?: 'characters' | 'sentences' | 'words';
  errorFor?: (text: string) => string | null;
}) {
  const [text, setText] = useState(initial);
  const [focused, setFocused] = useState(false);
  const error = errorFor?.(text) ?? null;
  const floating = focused || text.length > 0;
  const accent = error != null ? AppColors.error : focused ? AppColors.primary : Colors.grey600;

  return (
    <View>
      <View
        style={{
          minHeight: 56,
          borderRadius: r(12),
          borderWidth: focused || error != null ? 2 : 1,
          borderColor: error != null ? AppColors.error : focused ? AppColors.primary : Colors.grey600,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 12,
        }}
      >
        {floating && prefixText != null && (
          <Text style={{ fontSize: 16, color: Colors.grey700 }}>{prefixText}</Text>
        )}
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={(raw) => {
            const v = (formatters ?? []).reduce((acc, fmt) => fmt(acc), raw);
            setText(v);
            onChanged(v);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          placeholder={floating ? undefined : labelText}
          placeholderTextColor={Colors.grey600}
          // The sheets are always white; the theme's text colour is white in dark mode.
          style={{ flex: 1, fontSize: 16, paddingVertical: 14, color: AppColors.lightTextPrimary }}
        />
        {floating && (
          <View style={{ position: 'absolute', left: 8, top: -9, backgroundColor: Colors.white, paddingHorizontal: 4 }}>
            <Text style={{ fontSize: 12, color: accent }}>{labelText}</Text>
          </View>
        )}
      </View>
      {error != null && <FieldError text={error} />}
    </View>
  );
}

function FieldError({ text }: { text: string }) {
  return <Text style={{ fontSize: 12, color: AppColors.error, marginTop: 4, marginLeft: 12 }}>{text}</Text>;
}

function SheetHeader({ title, close }: { title: string; close: () => void }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={{ fontSize: sp(18), fontWeight: '800', color: AppColors.lightTextPrimary }}>{title}</Text>
      <Pressable onPress={() => close()} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="close_rounded" size={24} color={AppColors.lightTextPrimary} />
      </Pressable>
    </View>
  );
}

function SheetButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        width: '100%',
        height: h(48),
        backgroundColor: AppColors.primary,
        borderRadius: r(12),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: sp(15), fontWeight: '700', color: Colors.white }}>{label}</Text>
    </Pressable>
  );
}

/** The help sheet's `FutureBuilder`. */
function HelpSheet({ future }: { future: Promise<Record<string, string>> }) {
  const insets = useSafeAreaInsets();
  const [done, setDone] = useState(false);
  const [contacts, setContacts] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    future
      .then((c) => alive && setContacts(c))
      .catch(() => {})
      .finally(() => alive && setDone(true));
    return () => {
      alive = false;
    };
  }, [future]);

  const tile = (icon: string, title: string, subtitle: string, onTap: () => void) => (
    <Pressable onPress={onTap} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, minHeight: 64 }}>
      <Icon name={icon} size={24} color={AppColors.primary} />
      <View style={{ width: 16 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16 }}>{title}</Text>
        <Text style={{ fontSize: 14, color: Colors.grey700 }}>{subtitle}</Text>
      </View>
    </Pressable>
  );

  return (
    <View style={{ paddingLeft: w(20), paddingTop: h(20), paddingRight: w(20), paddingBottom: h(16) + insets.bottom }}>
      <Text style={{ fontSize: sp(17), fontWeight: '800' }}>Need help with KYC?</Text>
      <View style={{ height: h(6) }} />
      <Text style={{ fontSize: sp(13), color: Colors.grey700 }}>
        Upload clear photos of each document, with every corner visible. Your documents are reviewed after you submit.
      </Text>
      <View style={{ height: h(16) }} />
      {!done ? (
        <View style={{ alignItems: 'center' }}>
          <ActivityIndicator color={AppColors.primary} size="large" />
        </View>
      ) : Object.keys(contacts).length === 0 ? (
        <Text style={{ fontSize: sp(13), color: Colors.grey700 }}>
          Support contact details are not available right now. Please try again later.
        </Text>
      ) : (
        <>
          {contacts['phone'] != null &&
            tile('call_rounded', 'Call support', contacts['phone'], () => {
              Linking.openURL(`tel:${indianPhone(`${contacts['phone']}`)}`).catch(() => {});
            })}
          {contacts['email'] != null &&
            tile('email_rounded', 'Email support', contacts['email'], () => {
              Linking.openURL(
                `mailto:${contacts['email']}?subject=${encodeURIComponent('Help with rider KYC')}`,
              ).catch(() => {});
            })}
        </>
      )}
    </View>
  );
}

function KycDocumentCard({
  icon,
  iconColor,
  title,
  subtitle,
  isUploaded,
  isActive = false,
  buttonLabel = 'Upload',
  onTap,
  error = null,
  onLayout,
}: {
  error?: string | null;
  onLayout?: (e: { nativeEvent: { layout: { y: number } } }) => void;
  icon: string;
  iconColor: string;
  title: string;
  subtitle: string;
  isUploaded: boolean;
  isActive?: boolean;
  buttonLabel?: string;
  onTap: () => void;
}) {
  const tealPrimary = AppColors.primary;
  const darkText = AppColors.lightTextPrimary;
  const subtitleColor = AppColors.lightTextSecondary;
  const borderColor = AppColors.lightBorder;

  return (
    <Pressable
      onPress={onTap}
      onLayout={onLayout}
      style={{
        paddingHorizontal: w(14),
        paddingVertical: h(14),
        backgroundColor: Colors.white,
        borderRadius: r(14),
        borderWidth: isActive || error != null ? 1.5 : 1,
        borderColor: error != null ? AppColors.error : isActive ? tealPrimary : borderColor,
        shadowColor: '#000000',
        shadowOpacity: 0.02,
        shadowRadius: 5,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      {/* Left Circle Icon */}
      <View style={{ padding: r(10), backgroundColor: withAlpha(iconColor, 0.1), borderRadius: 999 }}>
        <Icon name={icon} size={sp(22)} color={iconColor} />
      </View>
      <View style={{ width: w(12) }} />

      {/* Title & Subtitle */}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: sp(14.5), fontWeight: '700', color: darkText }}>{title}</Text>
        <View style={{ height: h(2) }} />
        <Text style={{ fontSize: sp(11.5), fontWeight: '400', color: subtitleColor }}>{subtitle}</Text>
        {error != null && (
          <Text style={{ fontSize: sp(11.5), fontWeight: '600', color: AppColors.error, marginTop: h(4) }}>
            {error}
          </Text>
        )}
      </View>
      <View style={{ width: w(8) }} />

      {/* Right Status Badge / Action Button */}
      {isUploaded ? (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View
            style={{
              paddingHorizontal: w(8),
              paddingVertical: h(4),
              backgroundColor: withAlpha(AppColors.online, 0.1),
              borderRadius: r(12),
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Icon name="check_circle_rounded" size={sp(14)} color={AppColors.online} />
            <View style={{ width: w(4) }} />
            <Text style={{ fontSize: sp(12), fontWeight: '700', color: AppColors.online }}>Added</Text>
          </View>
          <View style={{ width: w(6) }} />
          <Icon name="chevron_right_rounded" size={sp(20)} color={subtitleColor} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ padding: r(4), borderRadius: 999, borderWidth: 1, borderColor: tealPrimary }}>
              <Icon name="arrow_upward_rounded" size={sp(12)} color={tealPrimary} />
            </View>
            <View style={{ width: w(6) }} />
            <Text style={{ fontSize: sp(13), fontWeight: '600', color: tealPrimary }}>{buttonLabel}</Text>
          </View>
          <View style={{ width: w(6) }} />
          <Icon name="chevron_right_rounded" size={sp(20)} color={subtitleColor} />
        </View>
      )}
    </Pressable>
  );
}

function PhotoSourceTile({ icon, title, onTap }: { icon: string; title: string; onTap: () => void }) {
  return (
    <Pressable onPress={onTap} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20 }}>
      <Icon name={icon} color={AppColors.lightTextPrimary} />
      <View style={{ width: 16 }} />
      <Text style={{ fontSize: 16, color: AppColors.lightTextPrimary }}>{title}</Text>
    </Pressable>
  );
}
