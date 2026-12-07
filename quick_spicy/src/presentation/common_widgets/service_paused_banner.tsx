import React, { useEffect } from 'react';
import { View } from 'react-native';

import { ApiPaths } from '../../core/config/api_config';
import { FutureProvider, useProviderRef, useWatch } from '../../core/state/riverpod';
import { apiClientProvider } from '../../di/network_providers';
import { Icon } from '../../ui/Icon';
import { Text } from '../../ui/Text';
import { UserLocation } from '../home/viewmodels/user_location_provider';

export interface ServiceStatus {
  paused: boolean;
  message: string;
  resumeAt: Date | null;
}

/**
 * The admin's "pause orders" switch for where the customer is (a zone, or every
 * zone). Not paused when the check fails: pricing and place-order refuse with
 * the same message anyway.
 */
export const serviceStatusProvider = FutureProvider<ServiceStatus>(async (ref) => {
  const here = UserLocation.discoveryPoint;
  try {
    const d = await ref.watch(apiClientProvider).get<Record<string, any>>(ApiPaths.serviceStatus, {
      query: { lat: here?.lat, lng: here?.lng },
      auth: false,
    });
    const resume = d?.['resumeAt'] ? new Date(d['resumeAt']) : null;
    return {
      paused: d?.['servicePaused'] === true || d?.['paused'] === true,
      message: `${d?.['message'] ?? ''}`.trim(),
      resumeAt: resume != null && !Number.isNaN(resume.getTime()) ? resume : null,
    };
  } catch {
    return { paused: false, message: '', resumeAt: null };
  }
});

/** Text for a paused service: the admin's message, and when it resumes if set. */
export function servicePausedText(s: ServiceStatus): string {
  const base = s.message.length > 0 ? s.message : 'Ordering is paused right now.';
  if (s.resumeAt == null) return base;
  return `${base} Back around ${s.resumeAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.`;
}

/** Amber strip above the bottom nav while ordering is paused; re-checked every minute. */
export function ServicePausedBanner() {
  const ref = useProviderRef();
  const status = useWatch(serviceStatusProvider).valueOrNull;
  useEffect(() => {
    const t = setInterval(() => ref.invalidate(serviceStatusProvider), 60_000);
    return () => clearInterval(t);
  }, [ref]);
  if (status == null || !status.paused) return null;
  return (
    <View style={{ backgroundColor: '#FEF3C7', paddingVertical: 8, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center' }}>
      <Icon name="pause_circle_outline_rounded" color="#B45309" size={18} />
      <View style={{ width: 8 }} />
      <Text style={{ flex: 1, color: '#92400E', fontSize: 12.5, lineHeight: 17, fontWeight: '600' }}>{servicePausedText(status)}</Text>
    </View>
  );
}
