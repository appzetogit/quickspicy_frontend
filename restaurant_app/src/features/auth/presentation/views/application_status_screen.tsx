import React from "react";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "../../../../ui/Text";
import { Icon } from "../../../../ui/Icon";
import { router } from "../../../../ui/router";
import { useProviderRef } from "../../../../core/state/riverpod";
import {
  Colors,
  withAlpha,
} from "../../../../presentation/branding/app_colors";
import { AppColors } from "../../../../config/theme/app_colors";
import { authControllerProvider } from "../controllers/auth_controller";

export interface ApplicationStatusScreenProps {
  status: string;
  message: string;
}

/**
 * Shown after OTP login when the restaurant tied to that phone number is
 * `pending` (awaiting admin approval) or `rejected`. There's no dashboard
 * to fall back to in either case — this screen is a dead end until the
 * backend status changes.
 */
export function ApplicationStatusScreen({
  status,
  message,
}: ApplicationStatusScreenProps) {
  const ref = useProviderRef();
  const isRejected = status === "rejected";

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: AppColors.primarySurfaceSoft }}
    >
      <View
        style={{
          flex: 1,
          paddingHorizontal: 24,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <View
          style={{
            width: 96,
            height: 96,
            borderRadius: 48,
            backgroundColor: isRejected
              ? withAlpha(AppColors.error, 0.1)
              : withAlpha(AppColors.primary, 0.1),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name={isRejected ? "cancel_outlined" : "hourglass_top_rounded"}
            color={isRejected ? AppColors.error : AppColors.primary}
            size={48}
          />
        </View>
        <View style={{ height: 28 }} />
        <Text
          style={{
            textAlign: "center",
            fontSize: 24,
            fontWeight: "900",
            color: Colors.black87,
          }}
        >
          {isRejected ? "Application Rejected" : "Application Under Review"}
        </Text>
        <View style={{ height: 12 }} />
        <Text
          style={{
            textAlign: "center",
            fontSize: 14,
            color: Colors.black54,
            lineHeight: 14 * 1.5,
          }}
        >
          {message}
        </Text>
        <View style={{ height: 32 }} />
        <View
          style={{
            alignSelf: "stretch",
            padding: 16,
            backgroundColor: AppColors.primarySurfaceSoft,
            borderRadius: 16,
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          <Icon name="support_agent" color={AppColors.primary} size={28} />
          <View style={{ width: 16 }} />
          <Text
            style={{
              flex: 1,
              fontSize: 12,
              color: Colors.black54,
              lineHeight: 12 * 1.4,
            }}
          >
            Questions about your application? Reach out to our partner support
            team.
          </Text>
        </View>
        <View style={{ height: 40 }} />
        <Pressable
          onPress={async () => {
            await ref.read(authControllerProvider.notifier).logout();
            router.go("/login");
          }}
          style={({ pressed }) => ({
            alignSelf: "stretch",
            height: 56,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: Colors.black12,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed
              ? withAlpha(Colors.black, 0.05)
              : "transparent",
          })}
        >
          <Text
            style={{ fontSize: 16, fontWeight: "bold", color: Colors.black87 }}
          >
            Back to Login
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
