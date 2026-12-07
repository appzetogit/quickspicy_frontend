import React from 'react';
import { View } from 'react-native';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';

export interface StepProgressHeaderProps {
  currentStep: number; // 0-indexed
  stepTitles: string[];
}

/**
 * The numbered step indicator + "STEP X OF 4" / percentage badge shown atop
 * the registration wizard.
 */
export function StepProgressHeader({ currentStep, stepTitles }: StepProgressHeaderProps) {
  const total = stepTitles.length;
  const percent = Math.round(((currentStep + 1) / total) * 100);

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {Array.from({ length: total * 2 - 1 }, (_, i) => {
          if (i % 2 === 1) {
            const leftStepDone = Math.trunc((i - 1) / 2) < currentStep;
            return (
              <View
                key={i}
                style={{
                  flex: 1,
                  height: 3,
                  marginHorizontal: 4,
                  backgroundColor: leftStepDone ? AppColors.primary : Colors.black12,
                }}
              />
            );
          }
          const stepIndex = Math.trunc(i / 2);
          const isDone = stepIndex < currentStep;
          const isCurrent = stepIndex === currentStep;
          return (
            <View
              key={i}
              style={{
                width: 32,
                height: 32,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 16,
                backgroundColor: isDone || isCurrent ? AppColors.primary : Colors.white,
                borderWidth: 1.5,
                borderColor: isDone || isCurrent ? AppColors.primary : Colors.black12,
              }}
            >
              {isDone ? (
                <Icon name="check" color={Colors.white} size={18} />
              ) : (
                <Text style={{ color: isCurrent ? Colors.white : Colors.black38, fontWeight: '700', fontSize: 14 }}>
                  {`${stepIndex + 1}`}
                </Text>
              )}
            </View>
          );
        })}
      </View>
      <View style={{ height: 16 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: AppColors.primary, fontWeight: '700', fontSize: 12, letterSpacing: 0.5 }}>
          {`STEP ${currentStep + 1} OF ${total}`}
        </Text>
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 4,
            backgroundColor: withAlpha(AppColors.primary, 0.1),
            borderRadius: 20,
          }}
        >
          <Text style={{ color: AppColors.primary, fontWeight: '700', fontSize: 12 }}>{`${percent}%`}</Text>
        </View>
      </View>
      <View style={{ height: 6 }} />
      <Text style={{ fontSize: 22, fontWeight: '900', color: Colors.black87 }}>{stepTitles[currentStep]}</Text>
    </View>
  );
}
