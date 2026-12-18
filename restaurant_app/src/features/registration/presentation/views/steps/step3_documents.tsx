import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import { Text } from '../../../../../ui/Text';
import { Icon } from '../../../../../ui/Icon';
import { showDialog } from '../../../../../ui/overlay';
import { useRead } from '../../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../../config/theme/app_colors';
import { registrationControllerProvider } from '../../controllers/registration_controller';
import { ImagePickerTile, MultiImagePickerGrid, pickImageWithSourceSheet } from '../../widgets/image_picker_tile';
import { LabeledTextField } from '../../widgets/labeled_text_field';

export interface Step3DocumentsProps {
  onValidityChanged: (valid: boolean) => void;
}

const _upperCase = (t: string) => t.toUpperCase();
const _alnumOnly = (t: string) => t.replace(/[^A-Za-z0-9]/g, '');
const _maxLength = (n: number) => (t: string) => t.slice(0, n);

export function Step3Documents({ onValidityChanged }: Step3DocumentsProps) {
  const read = useRead();
  const [form] = useState(() => read(registrationControllerProvider.notifier).form);

  const [panNumber, setPanNumber] = useState(form.panNumber);
  const [nameOnPan, setNameOnPan] = useState(form.nameOnPan);
  const [gstNumber, setGstNumber] = useState(form.gstNumber);
  const [gstLegalName, setGstLegalName] = useState(form.gstLegalName);
  const [gstAddress, setGstAddress] = useState(form.gstAddress);
  const [fssaiNumber, setFssaiNumber] = useState(form.fssaiNumber);
  const [, setTick] = useState(0);
  const setState = () => setTick((t) => t + 1);

  const notify = () => onValidityChanged(form.isStep3Valid);

  useEffect(() => {
    notify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickFssaiExpiry = async () => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    // Only today or later: an expired licence can't be used to onboard.
    const [y, m, d] = form.fssaiExpiry.split('-').map(Number);
    const current = y && m && d ? new Date(y, m - 1, d) : null;
    const picked = await showDialog<Date>({
      useDefaultContainer: false,
      builder: (close) => (
        <DatePickerDialog
          initialDate={current != null && current >= today ? current : new Date(today.getTime() + 365 * 24 * 60 * 60 * 1000)}
          firstDate={today}
          lastDate={new Date(now.getFullYear() + 10, 0, 1)}
          close={close}
        />
      ),
    });
    if (picked == null) return;
    form.fssaiExpiry = `${String(picked.getFullYear()).padStart(4, '0')}-${String(picked.getMonth() + 1).padStart(2, '0')}-${String(picked.getDate()).padStart(2, '0')}`;
    setState();
    notify();
  };

  return (
    <ScrollView
      contentContainerStyle={{ paddingTop: 12, paddingHorizontal: 24, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
    >
      <SectionCard title="Restaurant photos">
        <ImagePickerTile
          label="Restaurant logo / profile photo"
          image={form.profileImage}
          required
          onPick={async () => {
            const file = await pickImageWithSourceSheet();
            if (file != null) {
              form.profileImage = file;
              setState();
              notify();
            }
          }}
          onRemove={() => {
            form.profileImage = null;
            setState();
            notify();
          }}
        />
        <View style={{ height: 20 }} />
        <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>
          Menu photos (up to 10)
          <Text style={{ color: AppColors.error }}> *</Text>
        </Text>
        <View style={{ height: 8 }} />
        <MultiImagePickerGrid
          images={form.menuImages}
          onAdd={async () => {
            const file = await pickImageWithSourceSheet();
            if (file != null) {
              form.menuImages.push(file);
              setState();
              notify();
            }
          }}
          onRemove={(index) => {
            form.menuImages.splice(index, 1);
            setState();
            notify();
          }}
        />
      </SectionCard>
      <View style={{ height: 20 }} />
      <SectionCard title="PAN details">
        <LabeledTextField
          label="PAN number"
          controller={panNumber}
          hint="ABCDE1234F"
          required
          autoCapitalize="characters"
          inputFormatters={[_alnumOnly, _maxLength(10), _upperCase]}
          errorText={form.fieldError('panNumber')}
          onChanged={(v) => {
            setPanNumber(v);
            form.panNumber = v;
            notify();
          }}
        />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Name on PAN"
          controller={nameOnPan}
          required
          autoCapitalize="characters"
          errorText={form.fieldError('nameOnPan')}
          onChanged={(v) => {
            setNameOnPan(v);
            form.nameOnPan = v;
            notify();
          }}
        />
        <View style={{ height: 16 }} />
        <ImagePickerTile
          label="PAN card image"
          image={form.panImage}
          height={100}
          required
          onPick={async () => {
            const file = await pickImageWithSourceSheet();
            if (file != null) {
              form.panImage = file;
              setState();
              notify();
            }
          }}
          onRemove={() => {
            form.panImage = null;
            setState();
            notify();
          }}
        />
      </SectionCard>
      <View style={{ height: 20 }} />
      <SectionCard title="GST details">
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: Colors.black87 }}>Registered for GST?</Text>
          <Switch
            value={form.gstRegistered}
            thumbColor={form.gstRegistered ? AppColors.primary : undefined}
            trackColor={{ true: withAlpha(AppColors.primary, 0.5) }}
            onValueChange={(v) => {
              form.gstRegistered = v;
              setState();
              notify();
            }}
          />
        </View>
        {form.gstRegistered && (
          <>
            <View style={{ height: 12 }} />
            <LabeledTextField
              label="GST number"
              controller={gstNumber}
              required
              autoCapitalize="characters"
              hint="22ABCDE1234F1Z5"
              inputFormatters={[_alnumOnly, _maxLength(15), _upperCase]}
              errorText={form.fieldError('gstNumber')}
              onChanged={(v) => {
                setGstNumber(v);
                form.gstNumber = v;
                notify();
              }}
            />
            <View style={{ height: 16 }} />
            <LabeledTextField
              label="GST legal name"
              controller={gstLegalName}
              required
              onChanged={(v) => {
                setGstLegalName(v);
                form.gstLegalName = v;
                notify();
              }}
            />
            <View style={{ height: 16 }} />
            <LabeledTextField
              label="GST address"
              controller={gstAddress}
              maxLines={2}
              required
              onChanged={(v) => {
                setGstAddress(v);
                form.gstAddress = v;
                notify();
              }}
            />
            <View style={{ height: 16 }} />
            <ImagePickerTile
              label="GST certificate image"
              image={form.gstImage}
              height={100}
              required
              onPick={async () => {
                const file = await pickImageWithSourceSheet();
                if (file != null) {
                  form.gstImage = file;
                  setState();
                  notify();
                }
              }}
              onRemove={() => {
                form.gstImage = null;
                setState();
                notify();
              }}
            />
          </>
        )}
      </SectionCard>
      <View style={{ height: 20 }} />
      <SectionCard title="FSSAI license">
        <LabeledTextField
          label="FSSAI number"
          controller={fssaiNumber}
          keyboardType="number-pad"
          hint="14-digit licence number"
          required
          inputFormatters={[(t) => t.replace(/[^0-9]/g, ''), _maxLength(14)]}
          errorText={form.fieldError('fssaiNumber')}
          onChanged={(v) => {
            setFssaiNumber(v);
            form.fssaiNumber = v;
            notify();
          }}
        />
        <View style={{ height: 16 }} />
        <LabeledTextField
          label="Expiry date"
          controller={form.fssaiExpiry}
          readOnly
          required
          hint="Select expiry date"
          errorText={form.fieldError('fssaiExpiry')}
          onTap={() => void pickFssaiExpiry()}
          suffixIcon={<Icon name="calendar_today_outlined" size={18} color={Colors.black54} />}
        />
        <View style={{ height: 16 }} />
        <ImagePickerTile
          label="FSSAI license image"
          image={form.fssaiImage}
          height={100}
          required
          onPick={async () => {
            const file = await pickImageWithSourceSheet();
            if (file != null) {
              form.fssaiImage = file;
              setState();
              notify();
            }
          }}
          onRemove={() => {
            form.fssaiImage = null;
            setState();
            notify();
          }}
        />
      </SectionCard>
    </ScrollView>
  );
}

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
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
      <View style={{ height: 18 }} />
      {children}
    </View>
  );
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/// RN: no native date picker package in the project, so Flutter's Material
/// showDatePicker calendar dialog is drawn here.
export function DatePickerDialog({
  initialDate,
  firstDate,
  lastDate,
  close,
}: {
  initialDate: Date;
  firstDate: Date;
  lastDate: Date;
  close: (v?: Date) => void;
}) {
  const [selected, setSelected] = useState(initialDate);
  const [month, setMonth] = useState(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
  const canPrev = month > new Date(firstDate.getFullYear(), firstDate.getMonth(), 1);
  const canNext = month < new Date(lastDate.getFullYear(), lastDate.getMonth(), 1);

  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: Array<number | null> = [
    ...Array.from({ length: month.getDay() }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const shiftMonth = (d: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + d, 1));

  return (
    <View style={{ width: 328, backgroundColor: Colors.white, borderRadius: 28, overflow: 'hidden', elevation: 6 }}>
      <View style={{ paddingTop: 16, paddingLeft: 24, paddingRight: 12, paddingBottom: 12 }}>
        <Text style={{ fontSize: 14, fontWeight: '500', color: '#49454F' }}>Select date</Text>
        <View style={{ height: 36 }} />
        <Text style={{ fontSize: 32, color: Colors.black }}>
          {`${WEEKDAYS_SHORT[selected.getDay()]}, ${MONTHS_SHORT[selected.getMonth()]} ${selected.getDate()}`}
        </Text>
      </View>
      <View style={{ height: 1, backgroundColor: '#CAC4D0' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 4, height: 52 }}>
        <Text style={{ flex: 1, fontSize: 14, fontWeight: '500', color: '#49454F' }}>
          {`${MONTHS_LONG[month.getMonth()]} ${month.getFullYear()}`}
        </Text>
        <Pressable disabled={!canPrev} onPress={() => shiftMonth(-1)} style={{ padding: 12 }}>
          <Icon name="chevron_left" color={canPrev ? '#49454F' : Colors.black26} />
        </Pressable>
        <Pressable disabled={!canNext} onPress={() => shiftMonth(1)} style={{ padding: 12 }}>
          <Icon name="chevron_right" color={canNext ? '#49454F' : Colors.black26} />
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: 12 }}>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAY_INITIALS.map((d, i) => (
            <View key={i} style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 14, color: Colors.black }}>{d}</Text>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {cells.map((day, i) => {
            if (day == null) return <View key={i} style={{ width: `${100 / 7}%`, height: 44 }} />;
            const date = new Date(month.getFullYear(), month.getMonth(), day);
            const enabled = date >= firstDate && date <= lastDate;
            const isSelected =
              date.getFullYear() === selected.getFullYear() &&
              date.getMonth() === selected.getMonth() &&
              date.getDate() === selected.getDate();
            return (
              <Pressable
                key={i}
                disabled={!enabled}
                onPress={() => setSelected(date)}
                style={{ width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isSelected ? AppColors.primary : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      color: isSelected ? Colors.white : enabled ? Colors.black : Colors.black38,
                    }}
                  >
                    {`${day}`}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', padding: 12, columnGap: 8 }}>
        <Pressable onPress={() => close()} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: AppColors.primary }}>Cancel</Text>
        </Pressable>
        <Pressable onPress={() => close(selected)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: AppColors.primary }}>OK</Text>
        </Pressable>
      </View>
    </View>
  );
}
