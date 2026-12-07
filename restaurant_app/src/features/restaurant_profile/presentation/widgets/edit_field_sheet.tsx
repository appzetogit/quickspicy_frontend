import React, { useState } from 'react';
import { Pressable, ScrollView, View, type KeyboardTypeOptions } from 'react-native';
import { AppColors } from '../../../../config/theme/app_colors';
import { Colors } from '../../../../presentation/branding/app_colors';
import { Icon } from '../../../../ui/Icon';
import { showModalBottomSheet, useOverlayClose } from '../../../../ui/overlay';
import { Text } from '../../../../ui/Text';
import { LabeledTextField } from '../../../registration/presentation/widgets/labeled_text_field';

export class EditFieldSpec {
  readonly key: string;
  readonly label: string;
  readonly initialValue: string;
  readonly keyboardType: KeyboardTypeOptions | null;
  readonly maxLines: number;
  readonly hint: string | null;

  constructor(p: {
    key: string;
    label: string;
    initialValue: string;
    keyboardType?: KeyboardTypeOptions | null;
    maxLines?: number;
    hint?: string | null;
  }) {
    this.key = p.key;
    this.label = p.label;
    this.initialValue = p.initialValue;
    this.keyboardType = p.keyboardType ?? null;
    this.maxLines = p.maxLines ?? 1;
    this.hint = p.hint ?? null;
  }
}

/**
 * A generic bottom-sheet edit form shared by Outlet Info's per-card "Edit"
 * links — avoids building a bespoke edit screen for every profile field
 * group. Resolves `{fieldKey: newValue}` on save, or `undefined` if cancelled.
 */
export function showEditFieldSheet({
  title,
  fields,
}: {
  title: string;
  fields: EditFieldSpec[];
}): Promise<Record<string, string> | undefined> {
  return showModalBottomSheet<Record<string, string>>({
    isScrollControlled: true,
    backgroundColor: 'transparent',
    borderRadius: 0,
    builder: () => <EditFieldSheetBody title={title} fields={fields} />,
  });
}

function EditFieldSheetBody({ title, fields }: { title: string; fields: EditFieldSpec[] }) {
  const pop = useOverlayClose();
  const [controllers, setControllers] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((field) => [field.key, field.initialValue])),
  );

  return (
    <View
      style={{
        backgroundColor: Colors.white,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingLeft: 20,
        paddingRight: 20,
        paddingTop: 24,
        // RN: viewInsets.bottom is handled by the sheet's KeyboardAvoidingView.
        paddingBottom: 24,
      }}
    >
      <ScrollView keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontWeight: '700', fontSize: 18, color: Colors.black87 }}>{title}</Text>
          <Pressable onPress={() => pop()} hitSlop={8} style={{ padding: 8 }}>
            <Icon name="close" color={Colors.black87} />
          </Pressable>
        </View>
        <View style={{ height: 8 }} />
        {fields.map((field) => (
          <React.Fragment key={field.key}>
            <LabeledTextField
              label={field.label}
              controller={controllers[field.key] ?? ''}
              onChanged={(v) => setControllers((c) => ({ ...c, [field.key]: v }))}
              keyboardType={field.keyboardType ?? undefined}
              maxLines={field.maxLines}
              hint={field.hint ?? undefined}
            />
            <View style={{ height: 16 }} />
          </React.Fragment>
        ))}
        <View style={{ height: 8 }} />
        <Pressable
          onPress={() => {
            const result = Object.fromEntries(
              Object.entries(controllers).map(([key, value]) => [key, value.trim()]),
            );
            pop(result);
          }}
          style={{
            width: '100%',
            height: 52,
            backgroundColor: AppColors.primary,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontWeight: '700', fontSize: 16, color: Colors.white }}>Save</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
