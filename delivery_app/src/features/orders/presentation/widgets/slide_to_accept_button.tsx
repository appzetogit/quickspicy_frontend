import React from 'react';
import { ActivityIndicator, Pressable } from 'react-native';
import { Text } from '../../../../ui/Text';
import { withAlpha } from '../../../../presentation/branding/app_colors';
import { HapticService } from '../../../../core/services/haptic_service';
import { AppColors } from '../../../../core/theme/app_colors';

export interface SlideToAcceptButtonProps {
  onAccept: () => void;
  isLoading?: boolean;
  text?: string;
}

export function SlideToAcceptButton({ onAccept, isLoading = false, text = 'ACCEPT ORDER' }: SlideToAcceptButtonProps) {
  return (
    <Pressable
      disabled={isLoading}
      onPress={() => {
        HapticService.light();
        onAccept();
      }}
      style={{
        height: 56,
        width: '100%',
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: isLoading ? withAlpha(AppColors.primary, 0.6) : AppColors.primary,
      }}
    >
      {isLoading ? (
        <ActivityIndicator size={24} color={AppColors.onPrimary} />
      ) : (
        <Text style={{ color: AppColors.onPrimary, fontWeight: '900', fontSize: 16, letterSpacing: 1.2 }}>
          {text.toUpperCase()}
        </Text>
      )}
    </Pressable>
  );
}
