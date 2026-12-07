import React from 'react';
import { Pressable, View, type KeyboardTypeOptions } from 'react-native';
import { Text, TextInput } from '../../../../ui/Text';
import { Colors } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';

export interface LabeledTextFieldProps {
  label: string;
  /** Dart `TextEditingController` → the field's current text. */
  controller: string;
  hint?: string;
  required?: boolean;
  keyboardType?: KeyboardTypeOptions;
  /** Dart `inputFormatters`, applied in order to every edit before [onChanged]. */
  inputFormatters?: Array<(text: string) => string>;
  maxLines?: number;
  enabled?: boolean;
  prefixText?: string;
  suffixIcon?: React.ReactNode;
  onChanged?: (value: string) => void;
  onTap?: () => void;
  readOnly?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  /** Inline validation message; turns the border red when set. */
  errorText?: string | null;
  maxLength?: number;
}

/**
 * The shared field chrome used across all 4 registration steps: a bold
 * label, a white rounded container, optional required-asterisk and helper
 * text.
 */
export function LabeledTextField({
  label,
  controller,
  hint,
  required = false,
  keyboardType,
  inputFormatters,
  maxLines = 1,
  enabled = true,
  prefixText,
  suffixIcon,
  onChanged,
  onTap,
  readOnly = false,
  autoCapitalize,
  errorText,
  maxLength,
}: LabeledTextFieldProps) {
  const fill = enabled ? Colors.white : '#F3F3F3';

  const handleChange = (raw: string) => {
    const next = (inputFormatters ?? []).reduce((t, f) => f(t), raw);
    onChanged?.(next);
  };

  const field = (
    <View
      pointerEvents={readOnly && onTap ? 'none' : 'auto'}
      style={{ flexDirection: 'row', alignItems: maxLines > 1 ? 'flex-start' : 'center', paddingHorizontal: 16 }}
    >
      {prefixText != null && (
        <Text style={{ fontSize: 14, color: Colors.black87, fontWeight: '600' }}>{prefixText}</Text>
      )}
      <TextInput
        value={controller}
        editable={enabled && !readOnly}
        onChangeText={handleChange}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        maxLength={maxLength}
        multiline={maxLines > 1}
        numberOfLines={maxLines}
        placeholder={hint}
        placeholderTextColor={Colors.black38}
        style={{
          flex: 1,
          fontSize: 14,
          color: Colors.black87,
          paddingVertical: 14,
          paddingHorizontal: 0,
          minHeight: maxLines > 1 ? 14 * 1.2 * maxLines + 28 : undefined,
          textAlignVertical: maxLines > 1 ? 'top' : 'center',
        }}
      />
      {suffixIcon != null && <View style={{ marginLeft: 8, marginRight: -4 }}>{suffixIcon}</View>}
    </View>
  );

  return (
    <View>
      <Text style={{ fontSize: 13, fontWeight: '700', color: Colors.black87 }}>
        {label}
        {required && <Text style={{ color: AppColors.error }}> *</Text>}
      </Text>
      <View style={{ height: 8 }} />
      <View
        style={{
          backgroundColor: fill,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: errorText ? AppColors.error : Colors.black12,
          overflow: 'hidden',
        }}
      >
        {onTap && enabled ? <Pressable onPress={onTap}>{field}</Pressable> : field}
      </View>
      {!!errorText && (
        <Text style={{ marginTop: 6, marginLeft: 4, fontSize: 12, color: AppColors.error }}>{errorText}</Text>
      )}
    </View>
  );
}
