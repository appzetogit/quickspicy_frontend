import { Notifier, NotifierProvider } from '../../../../core/state/riverpod';
import { ApiException } from '../../../../core/network/api_exception';
import { dioProvider } from '../../../../core/network/dio_client';
import { fcmServiceProvider } from '../../../../core/services/fcm_service';
import { RegistrationFormData } from '../../domain/registration_form_data';

export class RegistrationUiState {
  readonly currentStep: number;
  readonly isSubmitting: boolean;
  readonly submitError: string | null;
  readonly isSubmitted: boolean;

  constructor(
    p: { currentStep?: number; isSubmitting?: boolean; submitError?: string | null; isSubmitted?: boolean } = {},
  ) {
    this.currentStep = p.currentStep ?? 0;
    this.isSubmitting = p.isSubmitting ?? false;
    this.submitError = p.submitError ?? null;
    this.isSubmitted = p.isSubmitted ?? false;
  }

  copyWith(p: {
    currentStep?: number;
    isSubmitting?: boolean;
    submitError?: string | null;
    clearError?: boolean;
    isSubmitted?: boolean;
  }): RegistrationUiState {
    return new RegistrationUiState({
      currentStep: p.currentStep ?? this.currentStep,
      isSubmitting: p.isSubmitting ?? this.isSubmitting,
      submitError: p.clearError ? null : (p.submitError ?? this.submitError),
      isSubmitted: p.isSubmitted ?? this.isSubmitted,
    });
  }
}

/**
 * Drives the 4-step wizard. The actual form fields live on [form], a plain
 * mutable object the step widgets write into directly — see
 * [RegistrationFormData] for why that's simpler here than a `copyWith`
 * immutable model. Riverpod state ([RegistrationUiState]) only tracks the
 * wizard's own transient UI: which step is showing and submit progress.
 */
export class RegistrationController extends Notifier<RegistrationUiState> {
  form!: RegistrationFormData;

  build(): RegistrationUiState {
    this.form = new RegistrationFormData();
    return new RegistrationUiState();
  }

  prefillPhone(phone: string): void {
    this.form.ownerPhone = phone;
  }

  goToStep(step: number): void {
    this.state = this.state.copyWith({ currentStep: step });
  }

  nextStep(): void {
    if (this.state.currentStep < 3) {
      this.state = this.state.copyWith({ currentStep: this.state.currentStep + 1 });
    }
  }

  previousStep(): void {
    if (this.state.currentStep > 0) {
      this.state = this.state.copyWith({ currentStep: this.state.currentStep - 1 });
    }
  }

  async submit(): Promise<void> {
    this.state = this.state.copyWith({ isSubmitting: true, clearError: true });
    try {
      const dio = this.ref.read(dioProvider);
      const formData = await this.form.toFormData();
      // The new restaurant has no device token on the server yet (OTP verify
      // found no restaurant to attach it to), so the "approved" push had
      // nowhere to go (QA 233). Ignored by the server until it reads it.
      const fcmToken = await this.ref.read(fcmServiceProvider).currentToken().catch(() => null);
      if (fcmToken) {
        formData.append('fcmToken', fcmToken);
        formData.append('platform', 'mobile');
      }
      await dio.post('/food/restaurant/register', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      this.state = this.state.copyWith({ isSubmitting: false, isSubmitted: true });
    } catch (e) {
      // dio_client nests the real ApiException in the rejected error's `.error`.
      const nested = (e as { error?: unknown } | null)?.error;
      const message =
        e instanceof ApiException
          ? e.message
          : nested instanceof ApiException
            ? nested.message
            : 'Registration failed. Please try again.';
      this.state = this.state.copyWith({ isSubmitting: false, submitError: message });
    }
  }
}

export const registrationControllerProvider = NotifierProvider<RegistrationController, RegistrationUiState>(
  () => new RegistrationController(),
);
