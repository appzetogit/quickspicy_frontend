import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  TextInput as RNTextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import Svg, { ClipPath, Defs, Image as SvgImage, Path } from "react-native-svg";
import axios from "axios";
import { Image } from "expo-image";
import { Text, TextInput } from "../../../../ui/Text";
import { Icon } from "../../../../ui/Icon";
import { router } from "../../../../ui/router";
import { useProviderRef } from "../../../../core/state/riverpod";
import {
  Colors,
  withAlpha,
} from "../../../../presentation/branding/app_colors";
import { AppColors } from "../../../../config/theme/app_colors";
import { ApiException } from "../../../../core/network/api_exception";
import { LegalLinksText } from "../../../../core/widgets/legal_page_sheet";
import { authControllerProvider } from "../controllers/auth_controller";
import {
  AuthAuthenticated,
  AuthNeedsRegistration,
  AuthPendingApproval,
  AuthRejected,
} from "../controllers/auth_state";

const _otpLength = 4;

const onboardImage = require("../../../../../assets/images/onboarding_3.webp");
// The launcher icon (app.json "icon"), so the login carries the same brand mark.
const appLogo = require("../../../../../assets/images/logo_small.webp");

function messageFor(e: unknown): string {
  if (e instanceof ApiException) return e.message;
  // Dio wraps the server's message (e.g. "Account not found. Please contact
  // QuickSpicy to register your restaurant.") in DioException.error; reading
  // only ApiException showed every such refusal as a generic error.
  if (axios.isAxiosError(e) && (e as any).error instanceof ApiException) {
    return ((e as any).error as ApiException).message;
  }
  return "Something went wrong. Please try again.";
}

export function LoginScreen() {
  const ref = useProviderRef();
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();

  const [showOtp, setShowOtp] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const mobileInputRef = useRef<RNTextInput>(null);
  const [mobileText, setMobileText] = useState("");
  const [mobileFocused, setMobileFocused] = useState(false);

  const otpInputRef = useRef<RNTextInput>(null);
  const [otpText, setOtpText] = useState("");
  const [otpFocused, setOtpFocused] = useState(false);

  const resendTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [resendSeconds, setResendSeconds] = useState(45);
  const resendSecondsRef = useRef(45);

  const mounted = useRef(true);
  // Latest values for the async handlers (Dart reads its fields directly).
  const phoneRef = useRef("");
  phoneRef.current = mobileText.trim();
  const otpRef = useRef("");
  otpRef.current = otpText;
  const submittingRef = useRef(false);
  submittingRef.current = isSubmitting;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (resendTimer.current) clearInterval(resendTimer.current);
    };
  }, []);

  const startTimer = useCallback(() => {
    resendSecondsRef.current = 45;
    setResendSeconds(45);
    if (resendTimer.current) clearInterval(resendTimer.current);
    const timer = setInterval(() => {
      if (!mounted.current) {
        clearInterval(timer);
        return;
      }
      if (resendSecondsRef.current > 0) {
        resendSecondsRef.current -= 1;
        setResendSeconds(resendSecondsRef.current);
      } else {
        clearInterval(timer);
      }
    }, 1000);
    resendTimer.current = timer;
  }, []);

  const isPhoneValid = () => /^[6-9]\d{9}$/.test(phoneRef.current);

  const onLoginPressed = async () => {
    if (!isPhoneValid()) {
      setErrorText("Enter a valid 10-digit mobile number");
      return;
    }
    setIsSubmitting(true);
    setErrorText(null);
    try {
      await ref
        .read(authControllerProvider.notifier)
        .requestOtp(phoneRef.current);
      if (!mounted.current) return;
      setShowOtp(true);
      startTimer();
      setTimeout(() => otpInputRef.current?.focus(), 0);
    } catch (e) {
      if (mounted.current) setErrorText(messageFor(e));
    } finally {
      if (mounted.current) setIsSubmitting(false);
    }
  };

  const onResendPressed = async () => {
    if (resendSecondsRef.current > 0 || submittingRef.current) return;
    setIsSubmitting(true);
    setErrorText(null);
    try {
      await ref
        .read(authControllerProvider.notifier)
        .requestOtp(phoneRef.current);
      startTimer();
    } catch (e) {
      if (mounted.current) setErrorText(messageFor(e));
    } finally {
      if (mounted.current) setIsSubmitting(false);
    }
  };

  const onBackPressed = () => {
    setShowOtp(false);
    setErrorText(null);
    setOtpText("");
    otpRef.current = "";
  };

  const routeAfterAuth = () => {
    const state = ref.read(authControllerProvider);
    if (state instanceof AuthAuthenticated) {
      router.go("/orders");
    } else if (state instanceof AuthNeedsRegistration) {
      router.go("/register", state.phone);
    } else if (state instanceof AuthPendingApproval) {
      router.go("/application-status", {
        status: "pending",
        message: state.message,
      });
    } else if (state instanceof AuthRejected) {
      router.go("/application-status", {
        status: "rejected",
        message: state.message,
      });
    }
  };

  const onVerifyPressed = async () => {
    if (otpRef.current.length !== _otpLength) {
      setErrorText(`Enter the ${_otpLength}-digit code`);
      return;
    }
    setIsSubmitting(true);
    submittingRef.current = true;
    setErrorText(null);
    try {
      await ref
        .read(authControllerProvider.notifier)
        .verifyOtp({ phone: phoneRef.current, otp: otpRef.current });
      if (!mounted.current) return;
      routeAfterAuth();
    } catch (e) {
      if (mounted.current) setErrorText(messageFor(e));
    } finally {
      if (mounted.current) setIsSubmitting(false);
    }
  };

  // ---- Curved header -----------------------------------------------------

  const buildCurvedImage = () => {
    const H = screenHeight * 0.4;
    const imgH = screenHeight * 0.38;
    const W = screenWidth;
    return (
      <View style={{ height: H }}>
        <Svg
          width={W}
          height={H}
          style={{ position: "absolute", top: 0, left: 0 }}
        >
          <Defs>
            <ClipPath id="imageClipAuth">
              <Path d={imageClipPath(W, imgH)} />
            </ClipPath>
          </Defs>
          <Path d={orangeClipPath(W, H)} fill={AppColors.primary} />
          <SvgImage
            x={0}
            y={0}
            width={W}
            height={imgH}
            href={onboardImage}
            preserveAspectRatio="xMidYMid slice"
            clipPath="url(#imageClipAuth)"
          />
        </Svg>
        {showOtp ? (
          <Pressable
            onPress={onBackPressed}
            style={{
              position: "absolute",
              top: 50,
              left: 20,
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: Colors.white,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="arrow_back" color={AppColors.primary} />
          </Pressable>
        ) : null}
      </View>
    );
  };

  // ---- Shared bits -------------------------------------------------------

  const primaryButton = (label: string, onPress: () => void) => (
    <Pressable
      onPress={isSubmitting ? undefined : onPress}
      disabled={isSubmitting}
      style={{
        width: "100%",
        height: 56,
        borderRadius: 16,
        backgroundColor: isSubmitting
          ? withAlpha(Colors.black, 0.12)
          : AppColors.primary,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {isSubmitting ? (
        <View
          style={{
            height: 22,
            width: 22,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ActivityIndicator color={Colors.white} size="small" />
        </View>
      ) : (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{ fontSize: 16, fontWeight: "bold", color: Colors.white }}
          >
            {label}
          </Text>
          <View style={{ width: 8 }} />
          <Icon name="arrow_forward" size={20} color={Colors.white} />
        </View>
      )}
    </Pressable>
  );

  const errorLine = (gap: number) =>
    errorText != null ? (
      <>
        <View style={{ height: gap }} />
        <Text style={{ color: AppColors.error, fontSize: 12 }}>
          {errorText}
        </Text>
      </>
    ) : null;

  // ---- Login form --------------------------------------------------------

  const buildLoginForm = () => (
    <Animated.View key="login" entering={FadeIn.duration(300)}>
      <Text style={{ fontSize: 28, fontWeight: "900", color: Colors.black87 }}>
        Partner Login
      </Text>
      <View style={{ height: 8 }} />
      <Text style={{ fontSize: 14, color: Colors.black54 }}>
        Login with your registered mobile number to manage your restaurant
      </Text>
      <View style={{ height: 32 }} />
      <View
        style={{
          height: 56,
          backgroundColor: Colors.white,
          borderRadius: 16,
          borderColor:
            errorText != null
              ? AppColors.error
              : mobileFocused
                ? AppColors.primary
                : Colors.black12,
          borderWidth: mobileFocused ? 1.5 : 1.0,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <View style={{ width: 16 }} />
        <Icon name="phone" color={AppColors.primary} size={20} />
        <View style={{ width: 12 }} />
        <Text
          style={{ fontSize: 15, fontWeight: "bold", color: Colors.black87 }}
        >
          +91
        </Text>
        <View style={{ width: 8 }} />
        <View
          style={{ width: 1, height: 24, backgroundColor: Colors.black12 }}
        />
        <TextInput
          ref={mobileInputRef}
          value={mobileText}
          onChangeText={(v) => {
            setMobileText(v.replace(/\D/g, "").slice(0, 10));
            if (errorText != null) setErrorText(null);
          }}
          onFocus={() => setMobileFocused(true)}
          onBlur={() => setMobileFocused(false)}
          keyboardType="phone-pad"
          maxLength={10}
          onSubmitEditing={() => void onLoginPressed()}
          placeholder="Enter your mobile number"
          placeholderTextColor={Colors.black38}
          style={{
            flex: 1,
            paddingLeft: 12,
            color: Colors.black,
            fontSize: 15,
            height: "100%",
          }}
        />
        <View style={{ width: 12 }} />
      </View>
      {errorLine(8)}
      <View style={{ height: 32 }} />
      {primaryButton("Send OTP", () => void onLoginPressed())}
      <View style={{ height: 32 }} />
      <View
        style={{
          padding: 16,
          backgroundColor: AppColors.primarySurfaceSoft,
          borderRadius: 16,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <Icon name="storefront_outlined" color={AppColors.primary} size={28} />
        <View style={{ width: 16 }} />
        <Text
          style={{
            flex: 1,
            fontSize: 12,
            color: Colors.black54,
            lineHeight: 12 * 1.4,
          }}
        >
          {"New restaurant partner? Just verify your number — we'll take you " +
            "straight into the sign-up form if you don't have an account yet."}
        </Text>
      </View>
      <View style={{ height: 20 }} />
      <LegalLinksText prefix="By continuing, you agree to our" />
      <View style={{ height: 24 }} />
    </Animated.View>
  );

  // ---- OTP form ----------------------------------------------------------

  const buildOtpForm = () => (
    <Animated.View key="otp" entering={FadeIn.duration(300)}>
      <Text style={{ fontSize: 28, fontWeight: "900", color: Colors.black87 }}>
        Verify Your{" "}
        <Text
          style={{ fontSize: 28, fontWeight: "900", color: AppColors.primary }}
        >
          Number
        </Text>
      </Text>
      <View style={{ height: 8 }} />
      <Text style={{ fontSize: 14, color: Colors.black54 }}>
        Enter the code sent to
      </Text>
      <View style={{ height: 4 }} />
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text
          style={{ fontSize: 15, fontWeight: "bold", color: Colors.black87 }}
        >{`+91 ${phoneRef.current}`}</Text>
        <View style={{ width: 8 }} />
        <Pressable onPress={onBackPressed} hitSlop={6}>
          <Icon name="edit_square" color={AppColors.primary} size={18} />
        </Pressable>
      </View>
      <View style={{ height: 32 }} />
      <View>
        <TextInput
          ref={otpInputRef}
          value={otpText}
          onChangeText={(v) => {
            const next = v.replace(/\D/g, "").slice(0, _otpLength);
            setOtpText(next);
            otpRef.current = next;
            setErrorText(null);
            if (next.length === _otpLength) void onVerifyPressed();
          }}
          onFocus={() => setOtpFocused(true)}
          onBlur={() => setOtpFocused(false)}
          keyboardType="number-pad"
          maxLength={_otpLength}
          caretHidden
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            opacity: 0,
          }}
        />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          {Array.from({ length: _otpLength }, (_, index) => {
            const digit = index < otpText.length ? otpText[index] : "";
            const isFocused =
              otpText.length === index ||
              (otpText.length === _otpLength && index === _otpLength - 1);
            const active = isFocused && otpFocused;
            return (
              <Pressable
                key={index}
                onPress={() => otpInputRef.current?.focus()}
              >
                <View
                  style={{
                    width: 60,
                    height: 60,
                    backgroundColor: Colors.white,
                    borderRadius: 12,
                    borderColor:
                      errorText != null
                        ? AppColors.error
                        : active
                          ? AppColors.primary
                          : Colors.black12,
                    borderWidth: active ? 1.5 : 1.0,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {digit.length > 0 ? (
                    <Text
                      style={{
                        color: Colors.black,
                        fontSize: 24,
                        fontWeight: "bold",
                      }}
                    >
                      {digit}
                    </Text>
                  ) : active ? (
                    <Text
                      style={{
                        color: AppColors.primary,
                        fontSize: 24,
                        fontWeight: "300",
                      }}
                    >
                      |
                    </Text>
                  ) : (
                    <Icon name="circle" size={8} color={Colors.black26} />
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
      {errorLine(12)}
      <View style={{ height: 10 }} />
      <View style={{ alignItems: "center" }}>
        {resendSeconds > 0 ? (
          <Text style={{ fontSize: 13, color: Colors.black54 }}>
            {"Didn't receive the code? "}
            <Text
              style={{
                fontSize: 13,
                color: AppColors.primary,
                fontWeight: "bold",
              }}
            >
              {`Resend in 00:${String(resendSeconds).padStart(2, "0")}`}
            </Text>
          </Text>
        ) : (
          <Pressable onPress={() => void onResendPressed()}>
            <Text style={{ fontSize: 13, color: Colors.black54 }}>
              {"Didn't receive the code? "}
              <Text
                style={{
                  fontSize: 13,
                  color: AppColors.primary,
                  fontWeight: "bold",
                }}
              >
                Resend OTP
              </Text>
            </Text>
          </Pressable>
        )}
      </View>
      <View style={{ height: 32 }} />
      <View
        style={{
          padding: 16,
          backgroundColor: AppColors.primarySurfaceSoft,
          borderRadius: 16,
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <View
          style={{
            padding: 12,
            backgroundColor: Colors.white,
            borderRadius: 999,
            shadowColor: AppColors.primary,
            shadowOpacity: 0.1,
            shadowRadius: 5,
            shadowOffset: { width: 0, height: 0 },
            elevation: 5,
          }}
        >
          <Icon
            name="verified_user_outlined"
            color={AppColors.primary}
            size={28}
          />
        </View>
        <View style={{ width: 16 }} />
        <View style={{ flex: 1 }}>
          <Text
            style={{ fontWeight: "bold", fontSize: 14, color: Colors.black87 }}
          >
            {"Secure & Safe"}
          </Text>
          <View style={{ height: 4 }} />
          <Text
            style={{
              fontSize: 12,
              color: Colors.black54,
              lineHeight: 12 * 1.4,
            }}
          >
            {"We'll never share your number\nwith anyone."}
          </Text>
        </View>
      </View>
      <View style={{ height: 32 }} />
      {primaryButton("Verify & Continue", () => void onVerifyPressed())}
      <View style={{ height: 24 }} />
    </Animated.View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: AppColors.primarySurfaceSoft }}>
      <ScrollView keyboardShouldPersistTaps="handled">
        {buildCurvedImage()}
        <View
          style={{
            alignSelf: "center",
            marginTop: -56,
            marginBottom: 12,
            borderRadius: 24,
            borderWidth: 3,
            borderColor: Colors.white,
            backgroundColor: Colors.white,
            shadowColor: Colors.black,
            shadowOpacity: 0.15,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 6,
          }}
        >
          <Image
            source={appLogo}
            contentFit="cover"
            accessibilityLabel="QuickSpicy Restaurant Partner"
            style={{ width: 88, height: 88, borderRadius: 21 }}
          />
        </View>
        <View style={{ paddingHorizontal: 24, paddingVertical: 8 }}>
          {showOtp ? buildOtpForm() : buildLoginForm()}
        </View>
      </ScrollView>
    </View>
  );
}

/** _ImageClipperAuth.getClip */
function imageClipPath(width: number, height: number): string {
  return [
    "M0,0",
    `L0,${height - 90}`,
    `Q${width * 0.3},${height - 20} ${width * 0.6},${height - 30}`,
    `Q${width * 0.85},${height - 40} ${width},${height - 20}`,
    `L${width},0`,
    "Z",
  ].join(" ");
}

/** _OrangeClipperAuth.getClip */
function orangeClipPath(width: number, height: number): string {
  return [
    "M0,0",
    `L0,${height - 90}`,
    `Q${width * 0.3},${height - 30} ${width * 0.6},${height - 50}`,
    `Q${width * 0.85},${height - 70} ${width},${height - 50}`,
    `L${width},0`,
    "Z",
  ].join(" ");
}
