import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../../../ui/Text';
import { useRead } from '../../../../../core/state/riverpod';
import { Colors } from '../../../../../presentation/branding/app_colors';
import { registrationControllerProvider } from '../../controllers/registration_controller';
import { LabeledTextField } from '../../widgets/labeled_text_field';
import { SegmentedOption, SegmentedToggle } from '../../widgets/segmented_toggle';

export interface Step1RestaurantInfoProps {
  onValidityChanged: (valid: boolean) => void;
}

const digitsOnly = (t: string) => t.replace(/[^0-9]/g, '');
const maxLength = (n: number) => (t: string) => t.slice(0, n);

export function Step1RestaurantInfo({ onValidityChanged }: Step1RestaurantInfoProps) {
  const read = useRead();
  const [form] = useState(() => read(registrationControllerProvider.notifier).form);

  const [restaurantName, setRestaurantName] = useState(form.restaurantName);
  const [ownerName, setOwnerName] = useState(form.ownerName);
  const [ownerEmail, setOwnerEmail] = useState(form.ownerEmail);
  const [primaryContact, setPrimaryContact] = useState(form.primaryContactNumber);
  const [, setTick] = useState(0);
  const setState = () => setTick((t) => t + 1);

  const notify = () => onValidityChanged(form.isStep1Valid);

  useEffect(() => {
    notify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ScrollView
      contentContainerStyle={{ paddingTop: 12, paddingHorizontal: 24, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
    >
      <SectionCard title="Restaurant information">
        <LabeledTextField
          label="Restaurant name"
          controller={restaurantName}
          hint="e.g. Ujjwal's Restro"
          required
          maxLength={80}
          errorText={form.fieldError('restaurantName')}
          onChanged={(v) => {
            setRestaurantName(v);
            form.restaurantName = v;
            notify();
          }}
        />
        <View style={{ height: 20 }} />
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>Pure veg restaurant? *</Text>
        <View style={{ height: 8 }} />
        <SegmentedToggle<boolean>
          options={[new SegmentedOption(true, 'Yes, Pure Veg'), new SegmentedOption(false, 'No, Mixed Menu')]}
          value={form.pureVegRestaurant}
          onChanged={(v) => {
            form.pureVegRestaurant = v;
            setState();
            notify();
          }}
        />
        <View style={{ height: 6 }} />
        <Text style={{ fontSize: 11, color: Colors.black45 }}>
          This helps users filter restaurants by dietary preference.
        </Text>
      </SectionCard>
      <View style={{ height: 20 }} />
      <SectionCard
        title="Owner details"
        subtitle="These details will be used for all business communications and updates."
      >
        <LabeledTextField
          label="Full name"
          controller={ownerName}
          hint="Owner full name"
          required
          maxLength={60}
          autoCapitalize="words"
          errorText={form.fieldError('ownerName')}
          onChanged={(v) => {
            setOwnerName(v);
            form.ownerName = v;
            notify();
          }}
        />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Email address"
          controller={ownerEmail}
          hint="owner@example.com"
          required
          keyboardType="email-address"
          autoCapitalize="none"
          errorText={form.fieldError('ownerEmail')}
          onChanged={(v) => {
            setOwnerEmail(v);
            form.ownerEmail = v;
            notify();
          }}
        />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Phone number"
          controller={form.ownerPhone}
          required
          enabled={false}
          readOnly
          prefixText={'+91  '}
        />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Primary contact number (if different)"
          controller={primaryContact}
          hint="Same as owner phone if left blank"
          keyboardType="phone-pad"
          inputFormatters={[digitsOnly, maxLength(10)]}
          errorText={form.fieldError('primaryContactNumber')}
          onChanged={(v) => {
            setPrimaryContact(v);
            form.primaryContactNumber = v;
            notify();
          }}
        />
      </SectionCard>
    </ScrollView>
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
