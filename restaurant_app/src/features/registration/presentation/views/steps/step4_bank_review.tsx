import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../../../ui/Text';
import { useRead } from '../../../../../core/state/riverpod';
import { Colors } from '../../../../../presentation/branding/app_colors';
import { registrationControllerProvider } from '../../controllers/registration_controller';
import { LabeledTextField } from '../../widgets/labeled_text_field';
import { SegmentedOption, SegmentedToggle } from '../../widgets/segmented_toggle';

export interface Step4BankReviewProps {
  onValidityChanged: (valid: boolean) => void;
}

const _upperCase = (t: string) => t.toUpperCase();
const _digitsOnly = (t: string) => t.replace(/[^0-9]/g, '');
const _maxLength = (n: number) => (t: string) => t.slice(0, n);

export function Step4BankReview({ onValidityChanged }: Step4BankReviewProps) {
  const read = useRead();
  const [form] = useState(() => read(registrationControllerProvider.notifier).form);

  const [accountHolderName, setAccountHolderName] = useState(form.accountHolderName);
  const [accountNumber, setAccountNumber] = useState(form.accountNumber);
  const [confirmAccountNumber, setConfirmAccountNumber] = useState(form.confirmAccountNumber);
  const [ifscCode, setIfscCode] = useState(form.ifscCode);
  const [, setTick] = useState(0);

  const notify = () => onValidityChanged(form.isStep4Valid);

  useEffect(() => {
    notify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ScrollView
      contentContainerStyle={{ paddingTop: 12, paddingHorizontal: 24, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
    >
      <SectionCard
        title="Bank details"
        subtitle="Used for delivery payouts. You can also add this later from your dashboard."
      >
        <LabeledTextField
          label="Account holder name"
          controller={accountHolderName}
          required={form.hasBankDetails}
          autoCapitalize="characters"
          errorText={form.fieldError('accountHolderName')}
          onChanged={(v) => {
            setAccountHolderName(v);
            form.accountHolderName = v;
            notify();
          }}
        />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Account number"
          controller={accountNumber}
          keyboardType="number-pad"
          required={form.hasBankDetails}
          inputFormatters={[_digitsOnly, _maxLength(18)]}
          errorText={form.fieldError('accountNumber')}
          onChanged={(v) => {
            setAccountNumber(v);
            form.accountNumber = v;
            notify();
          }}
        />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Re-enter account number"
          controller={confirmAccountNumber}
          keyboardType="number-pad"
          required={form.hasBankDetails}
          inputFormatters={[_digitsOnly, _maxLength(18)]}
          errorText={form.fieldError('confirmAccountNumber')}
          onChanged={(v) => {
            setConfirmAccountNumber(v);
            form.confirmAccountNumber = v;
            notify();
          }}
        />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="IFSC code"
          controller={ifscCode}
          hint="e.g. SBIN0001234"
          autoCapitalize="characters"
          required={form.hasBankDetails}
          inputFormatters={[(t) => t.replace(/[^A-Za-z0-9]/g, ''), _maxLength(11), _upperCase]}
          errorText={form.fieldError('ifscCode')}
          onChanged={(v) => {
            setIfscCode(v);
            form.ifscCode = v;
            notify();
          }}
        />
        <View style={{ height: 16 }} />
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>Account type</Text>
        <View style={{ height: 8 }} />
        <SegmentedToggle<string>
          options={[new SegmentedOption('savings', 'Savings'), new SegmentedOption('current', 'Current')]}
          value={form.accountType}
          onChanged={(v) => {
            form.accountType = v;
            setTick((t) => t + 1);
          }}
        />
      </SectionCard>
      <View style={{ height: 20 }} />
      <SectionCard title="Review your application">
        <ReviewRow label="Restaurant" value={form.restaurantName} />
        <ReviewRow label="Type" value={form.pureVegRestaurant === true ? 'Pure Veg' : 'Mixed Menu'} />
        <ReviewRow label="Owner" value={form.ownerName} />
        <ReviewRow label="Phone" value={`+91 ${form.ownerPhone}`} />
        <ReviewRow
          label="Address"
          value={[form.addressLine1, form.city, form.state, form.pincode].filter((s) => s !== '').join(', ')}
        />
        <ReviewRow label="Cuisines" value={form.cuisines.length === 0 ? '—' : form.cuisines.join(', ')} />
        <ReviewRow label="Open days" value={form.openDays.length === 0 ? '—' : form.openDays.join(', ')} />
        <ReviewRow label="Hours" value={`${form.openingTime} – ${form.closingTime}`} />
        <ReviewRow label="Logo uploaded" value={form.profileImage != null ? 'Yes' : 'No'} />
        <ReviewRow label="Menu photos" value={`${form.menuImages.length} uploaded`} />
        <ReviewRow label="PAN" value={form.panNumber === '' ? 'Not provided' : form.panNumber} />
        <ReviewRow
          label="GST"
          value={form.gstRegistered ? (form.gstNumber === '' ? 'Registered' : form.gstNumber) : 'Not registered'}
        />
        <ReviewRow label="FSSAI" value={form.fssaiNumber === '' ? 'Not provided' : form.fssaiNumber} />
      </SectionCard>
    </ScrollView>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ paddingBottom: 12, flexDirection: 'row', alignItems: 'flex-start' }}>
      <View style={{ width: 110 }}>
        <Text style={{ fontSize: 12, color: Colors.black45, fontWeight: '600' }}>{label}</Text>
      </View>
      <Text style={{ flex: 1, fontSize: 13, color: Colors.black87, fontWeight: '600' }}>
        {value === '' ? '—' : value}
      </Text>
    </View>
  );
}

function SectionCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <View
      style={{
        width: '100%',
        padding: 20,
        backgroundColor: Colors.white,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: Colors.black12,
      }}
    >
      <Text style={{ fontSize: 16, fontWeight: '800', color: Colors.black87 }}>{title}</Text>
      {subtitle != null && (
        <>
          <View style={{ height: 4 }} />
          <Text style={{ fontSize: 12, color: Colors.black45 }}>{subtitle}</Text>
        </>
      )}
      <View style={{ height: 18 }} />
      {children}
    </View>
  );
}
