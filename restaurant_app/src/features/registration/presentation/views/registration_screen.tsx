import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { router } from '../../../../ui/router';
import { usePopScope } from '../../../../ui/pop_scope';
import { LegalLinksText } from '../../../../core/widgets/legal_page_sheet';
import { showDialog, showSnackBar } from '../../../../ui/overlay';
import { useListen, useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../config/theme/app_colors';
import { registrationControllerProvider } from '../controllers/registration_controller';
import { Step1RestaurantInfo } from './steps/step1_restaurant_info';
import { Step2Location } from './steps/step2_location';
import { Step3Documents } from './steps/step3_documents';
import { Step4BankReview } from './steps/step4_bank_review';
import { StepProgressHeader } from '../widgets/step_progress_header';

const _stepTitles = ['Restaurant Info', 'Location & Timings', 'Documents & Compliance', 'Bank & Review'];

export interface RegistrationScreenProps {
  initialPhone: string;
}

function DiscardDialog({ close }: { close: (v: boolean) => void }) {
  return (
    <View>
      <Text style={{ fontSize: 24, color: Colors.black87 }}>Discard application?</Text>
      <View style={{ height: 16 }} />
      <Text style={{ fontSize: 14, color: '#49454F' }}>Your progress on this registration will be lost.</Text>
      <View style={{ height: 24 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', columnGap: 8 }}>
        <Pressable onPress={() => close(false)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: AppColors.primary }}>Keep editing</Text>
        </Pressable>
        <Pressable onPress={() => close(true)} style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text style={{ fontSize: 14, fontWeight: '500', color: AppColors.error }}>Discard</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function RegistrationScreen({ initialPhone }: RegistrationScreenProps) {
  const ref = useProviderRef();
  const insets = useSafeAreaInsets();
  const uiState = useWatch(registrationControllerProvider);
  const [stepValid, setStepValid] = useState<boolean[]>([false, false, false, false]);
  const hasHandledSubmitSuccess = useRef(false);
  const mountedRef = useRef(true);

  // While typing, the progress header and the "please complete" card fold away
  // so the field being filled is not squeezed into a sliver above the keyboard.
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // PageView(physics: NeverScrollable) driven by nextPage/previousPage.
  const [pageWidth, setPageWidth] = useState(0);
  const page = useSharedValue(uiState.currentStep);
  const pagerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -page.value * pageWidth }] }));

  useEffect(() => {
    mountedRef.current = true;
    ref.read(registrationControllerProvider.notifier).prefillPhone(initialPhone);
    return () => {
      mountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animateToPage = (index: number) => {
    page.value = withTiming(index, { duration: 280, easing: Easing.inOut(Easing.ease) });
  };

  // Every edit re-renders, not only a valid/invalid flip: the "please
  // complete" card reads the form directly and went stale while a step stayed invalid.
  const [, bumpForm] = useState(0);
  const setValid = (i: number) => (v: boolean) => {
    bumpForm((n) => n + 1);
    setStepValid((prev) => {
      if (prev[i] === v) return prev;
      const next = [...prev];
      next[i] = v;
      return next;
    });
  };

  const confirmDiscard = async () => {
    const shouldDiscard = await showDialog<boolean>({ builder: (close) => <DiscardDialog close={close} /> });
    if (shouldDiscard === true && mountedRef.current) {
      router.go('/login');
    }
  };

  const onNext = (currentStep: number) => {
    if (currentStep === 3) {
      void ref.read(registrationControllerProvider.notifier).submit();
      return;
    }
    ref.read(registrationControllerProvider.notifier).nextStep();
    animateToPage(currentStep + 1);
  };

  const onBack = (currentStep: number) => {
    if (currentStep === 0) {
      void confirmDiscard();
      return;
    }
    ref.read(registrationControllerProvider.notifier).previousStep();
    animateToPage(currentStep - 1);
  };

  useListen(registrationControllerProvider, (previous, next) => {
    if (next.submitError != null && next.submitError !== previous?.submitError) {
      showSnackBar({ message: next.submitError, backgroundColor: AppColors.error });
    }
    if (next.isSubmitted && !hasHandledSubmitSuccess.current) {
      hasHandledSubmitSuccess.current = true;
      router.go('/register/success');
    }
  });

  const buildMissingFieldsHint = (currentStep: number) => {
    const missing = ref.read(registrationControllerProvider.notifier).form.missingFieldsForStep(currentStep);
    if (missing.length === 0) return null;

    return (
      <View style={{ paddingTop: 8, paddingHorizontal: 24 }}>
        <View
          style={{
            width: '100%',
            padding: 14,
            backgroundColor: withAlpha(AppColors.primary, 0.08),
            borderRadius: 14,
            borderWidth: 1,
            borderColor: withAlpha(AppColors.primary, 0.25),
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="info_outline" size={16} color={AppColors.primary} />
            <View style={{ width: 8 }} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: AppColors.primary }}>
              To continue, please complete:
            </Text>
          </View>
          <View style={{ height: 6 }} />
          {/* Capped: an 8-line list left the form no room once the keyboard
              opened, and Android dropped focus from the field just tapped. */}
          <ScrollView style={{ maxHeight: 84 }} nestedScrollEnabled>
            {missing.map((item) => (
              <View key={item} style={{ paddingLeft: 24, paddingTop: 2 }}>
                <Text style={{ fontSize: 12, color: Colors.black54 }}>{`•  ${item}`}</Text>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    );
  };

  const step = uiState.currentStep;
  const nextEnabled = stepValid[step] && !uiState.isSubmitting;

  // Hardware/gesture back walks the wizard back a step, and on the first
  // step asks before discarding and returning to login.
  usePopScope({
    canPop: false,
    onPopInvoked: (didPop) => {
      if (!didPop && !uiState.isSubmitting) onBack(step);
    },
  });

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: AppColors.primarySurfaceSoft,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      <View style={{ paddingTop: 12, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          onPress={() => void confirmDiscard()}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="close" color={Colors.black87} />
        </Pressable>
        <Text style={{ flex: 1, textAlign: 'center', fontSize: 14, fontWeight: '700', color: Colors.black54 }}>
          Restaurant onboarding
        </Text>
        <View style={{ width: 48 }} />
      </View>
      {!keyboardOpen && (
        <View style={{ paddingTop: 8, paddingHorizontal: 24 }}>
          <StepProgressHeader currentStep={step} stepTitles={_stepTitles} />
        </View>
      )}
      {/* minHeight: while the keyboard opens, the hint card and footer are still
          shown for a frame; on step 4 they squeezed the form to 0 and Android
          dropped focus from the tapped field, closing the keyboard again. */}
      <View
        style={{ flex: 1, minHeight: 240, overflow: 'hidden' }}
        onLayout={(e) => setPageWidth(e.nativeEvent.layout.width)}
      >
        {pageWidth > 0 && (
          <Animated.View style={[{ flex: 1, flexDirection: 'row', width: pageWidth * 4 }, pagerStyle]}>
            <View style={{ width: pageWidth }}>
              <Step1RestaurantInfo onValidityChanged={setValid(0)} />
            </View>
            <View style={{ width: pageWidth }}>
              <Step2Location onValidityChanged={setValid(1)} />
            </View>
            <View style={{ width: pageWidth }}>
              <Step3Documents onValidityChanged={setValid(2)} />
            </View>
            <View style={{ width: pageWidth }}>
              <Step4BankReview onValidityChanged={setValid(3)} />
            </View>
          </Animated.View>
        )}
      </View>
      {!keyboardOpen && !stepValid[step] && buildMissingFieldsHint(step)}
      {!keyboardOpen && step === 3 && (
        <View style={{ paddingTop: 10, paddingHorizontal: 24 }}>
          <LegalLinksText prefix="By submitting this application, you agree to our" />
        </View>
      )}
      <View style={{ paddingTop: 8, paddingHorizontal: 24, paddingBottom: keyboardOpen ? 10 : 20, flexDirection: 'row' }}>
        <Pressable
          disabled={uiState.isSubmitting}
          onPress={() => onBack(step)}
          style={{
            flex: 1,
            height: 52,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: Colors.black12,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text
            style={{
              fontSize: 14,
              fontWeight: '500',
              color: uiState.isSubmitting ? Colors.black38 : Colors.black87,
            }}
          >
            {step === 0 ? 'Cancel' : 'Back'}
          </Text>
        </Pressable>
        <View style={{ width: 12 }} />
        <Pressable
          disabled={!nextEnabled}
          onPress={() => onNext(step)}
          style={{
            flex: 2,
            height: 52,
            borderRadius: 16,
            // Brand orange, like the user app's primary buttons.
            backgroundColor: nextEnabled ? AppColors.primary : Colors.black12,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {uiState.isSubmitting ? (
            <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator size="small" color={Colors.white} />
            </View>
          ) : (
            <Text style={{ fontSize: 15, fontWeight: '700', color: nextEnabled ? Colors.white : Colors.black38 }}>
              {step === 3 ? 'Submit Application' : 'Next'}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
