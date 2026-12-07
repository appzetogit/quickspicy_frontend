import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '../../../../ui/Text';
import { Icon } from '../../../../ui/Icon';
import { h, r, sp, w } from '../../../../ui/screen_util';
import { router } from '../../../../ui/router';
import { useIsDarkMode } from '../../../../presentation/branding/app_theme';
import { withAlpha } from '../../../../presentation/branding/app_colors';
import { AppColors } from '../../../../core/theme/app_colors';
import { showEmergencyHelpSheet } from '../widgets/emergency_help_sheet';
import { showModalBottomSheet } from '../../../../ui/overlay';
import { useProviderRef } from '../../../../core/state/riverpod';
import { supportRepositoryProvider } from '../../data/support_repository';

type Json = Record<string, any>;

const STATUS_COLORS: Record<string, string> = {
  open: AppColors.warning,
  in_progress: '#3B82F6',
  resolved: AppColors.success,
  closed: AppColors.offline,
};

function statusLabel(status: string): string {
  const s = status.replace(/_/g, ' ');
  return s.length === 0 ? 'Open' : s[0].toUpperCase() + s.slice(1);
}

function formatDate(v: unknown): string {
  const d = typeof v === 'string' ? new Date(v) : null;
  if (d == null || isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** `AppColors.of(context)` — brightness-resolved palette from the theme constants. */
function usePaletteColors() {
  const d = useIsDarkMode();
  return {
    background: d ? AppColors.darkBackground : AppColors.lightBackground,
    surface: d ? AppColors.darkSurface : AppColors.lightSurface,
    textPrimary: d ? AppColors.darkTextPrimary : AppColors.lightTextPrimary,
    textSecondary: d ? AppColors.darkTextSecondary : AppColors.lightTextSecondary,
    border: d ? AppColors.darkBorder : AppColors.lightBorder,
  };
}

export function HelpScreen() {
  const c = usePaletteColors();
  const insets = useSafeAreaInsets();
  const ref = useProviderRef();

  // The rider's own tickets, newest first (GET /food/delivery/support-tickets).
  const [tickets, setTickets] = useState<Json[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);

  const loadTickets = useCallback(async () => {
    const result = await ref.read(supportRepositoryProvider).getSupportTickets();
    if (!mounted.current) return;
    result.when({
      success: (list) => {
        setTickets(list);
        setError(null);
      },
      failure: (e) => setError(e.message),
    });
  }, [ref]);

  useEffect(() => {
    mounted.current = true;
    void loadTickets();
    return () => {
      mounted.current = false;
    };
  }, [loadTickets]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadTickets();
    if (mounted.current) setRefreshing(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {/* AppBar(centerTitle: true, title: 'Help Centre') */}
      <View style={{ paddingTop: insets.top, backgroundColor: c.background }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          {router.canPop() && (
            <Pressable onPress={() => router.pop()} hitSlop={8} style={{ position: 'absolute', left: 4, padding: 12 }}>
              <Icon name="arrow_back" color={c.textPrimary} size={24} />
            </Pressable>
          )}
          <Text style={{ color: c.textPrimary, fontSize: 18, fontWeight: '800' }}>Help Centre</Text>
        </View>
      </View>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: w(20), paddingTop: h(24), paddingBottom: h(24) + insets.bottom }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[AppColors.primary]} tintColor={AppColors.primary} />}
      >
        <Text style={{ fontSize: sp(24), fontWeight: '900', color: c.textPrimary }}>How can we help?</Text>
        <View style={{ height: h(8) }} />
        <Text style={{ fontSize: sp(14), color: c.textSecondary, lineHeight: sp(14) * 1.5 }}>
          Raise a ticket and our support team will get back to you.
        </Text>
        <View style={{ height: h(32) }} />
        <HelpCard
          icon="chat_bubble_outline_rounded"
          title="Chat with Support"
          subtitle="Message our support desk directly"
          color={AppColors.primary}
          // Ad-hoc Navigator.push(ChatScreen(peerRole: 'ADMIN', title: 'Support')).
          onTap={() => void router.push('/chat', { peerRole: 'ADMIN', title: 'Support' })}
        />
        <View style={{ height: h(16) }} />
        <HelpCard
          icon="confirmation_number_outlined"
          title="Raise a Support Ticket"
          subtitle="Describe your issue and track the reply"
          color={AppColors.primary}
          // The new ticket shows in "My tickets" as soon as the form closes.
          onTap={() => void router.push('/help/ticket').then(() => loadTickets())}
        />
        <View style={{ height: h(16) }} />
        <HelpCard
          icon="report_problem_outlined"
          title="Emergency Contacts"
          subtitle="Medical, accident and police helplines"
          color={AppColors.error}
          onTap={() => void showEmergencyHelpSheet()}
        />

        <View style={{ height: h(28) }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, fontSize: sp(17), fontWeight: '800', color: c.textPrimary }}>My Tickets</Text>
          {tickets != null && tickets.length > 0 && (
            <Text style={{ fontSize: sp(12), fontWeight: '600', color: c.textSecondary }}>{`${tickets.length} total`}</Text>
          )}
        </View>
        <View style={{ height: h(12) }} />
        {tickets == null && error == null ? (
          <ActivityIndicator color={AppColors.primary} style={{ marginVertical: h(16) }} />
        ) : tickets == null || tickets.length === 0 ? (
          <View
            style={{
              alignItems: 'center',
              padding: r(20),
              backgroundColor: c.surface,
              borderRadius: r(16),
              borderWidth: 1,
              borderColor: c.border,
            }}
          >
            <Icon name="confirmation_number_outlined" color={c.textSecondary} size={sp(28)} />
            <View style={{ height: h(8) }} />
            <Text style={{ fontSize: sp(13), color: c.textSecondary, textAlign: 'center' }}>
              {error != null ? `Couldn't load your tickets. Pull down to retry.\n${error}` : "You haven't raised any tickets yet."}
            </Text>
          </View>
        ) : (
          <View style={{ gap: h(10) }}>
            {tickets.map((t, i) => (
              <TicketRow key={String(t['id'] ?? t['_id'] ?? i)} ticket={t} />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function TicketRow({ ticket }: { ticket: Json }) {
  const c = usePaletteColors();
  const status = String(ticket['status'] ?? 'open');
  const color = STATUS_COLORS[status] ?? AppColors.warning;
  const code = String(ticket['ticketId'] ?? '');
  const hasReply = String(ticket['adminResponse'] ?? '').trim().length > 0;

  return (
    <Pressable
      onPress={() => showTicketSheet(ticket)}
      style={({ pressed }) => ({
        padding: r(14),
        backgroundColor: c.surface,
        borderRadius: r(16),
        borderWidth: 1,
        borderColor: c.border,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: sp(14), fontWeight: '700', color: c.textPrimary }}>
          {String(ticket['subject'] ?? 'Support ticket')}
        </Text>
        <View style={{ width: w(8) }} />
        <View style={{ paddingHorizontal: w(8), paddingVertical: h(2), borderRadius: 999, backgroundColor: withAlpha(color, 0.15) }}>
          <Text style={{ fontSize: sp(10.5), fontWeight: '700', color }}>{statusLabel(status)}</Text>
        </View>
      </View>
      <View style={{ height: h(4) }} />
      <Text numberOfLines={2} style={{ fontSize: sp(12.5), color: c.textSecondary }}>
        {String(ticket['description'] ?? '')}
      </Text>
      <View style={{ height: h(6) }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: sp(11), color: c.textSecondary }}>
          {[code.length > 0 ? `#${code}` : '', formatDate(ticket['createdAt'])].filter((e) => e.length > 0).join(' · ')}
        </Text>
        {hasReply && (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Icon name="mark_chat_read_outlined" color={AppColors.primary} size={sp(14)} />
            <View style={{ width: w(4) }} />
            <Text style={{ fontSize: sp(11), fontWeight: '700', color: AppColors.primary }}>Replied</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

function showTicketSheet(ticket: Json) {
  void showModalBottomSheet({
    isScrollControlled: true,
    backgroundColor: AppColors.of().surface,
    builder: (close) => <TicketSheet ticket={ticket} close={close} />,
  });
}

function TicketSheet({ ticket, close }: { ticket: Json; close: () => void }) {
  const c = usePaletteColors();
  const insets = useSafeAreaInsets();
  const status = String(ticket['status'] ?? 'open');
  const color = STATUS_COLORS[status] ?? AppColors.warning;
  const reply = String(ticket['adminResponse'] ?? '').trim();
  const code = String(ticket['ticketId'] ?? '');

  return (
    <View style={{ backgroundColor: c.surface, padding: r(20), paddingBottom: h(20) + insets.bottom }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: sp(17), fontWeight: '800', color: c.textPrimary }}>
          {code.length > 0 ? `Ticket #${code}` : 'Support ticket'}
        </Text>
        <Pressable onPress={() => close()} hitSlop={10}>
          <Icon name="close_rounded" color={c.textPrimary} size={sp(22)} />
        </Pressable>
      </View>
      <View style={{ height: h(8) }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: w(8) }}>
        <View style={{ paddingHorizontal: w(8), paddingVertical: h(2), borderRadius: 999, backgroundColor: withAlpha(color, 0.15) }}>
          <Text style={{ fontSize: sp(11), fontWeight: '700', color }}>{statusLabel(status)}</Text>
        </View>
        <Text style={{ fontSize: sp(11.5), color: c.textSecondary }}>
          {[statusLabel(String(ticket['category'] ?? 'other')), formatDate(ticket['createdAt'])].filter((e) => e.length > 0).join(' · ')}
        </Text>
      </View>
      <View style={{ height: h(16) }} />
      <ScrollView style={{ maxHeight: h(380) }}>
        <Text style={{ fontSize: sp(15), fontWeight: '700', color: c.textPrimary }}>{String(ticket['subject'] ?? '')}</Text>
        <View style={{ height: h(6) }} />
        <Text style={{ fontSize: sp(13.5), color: c.textSecondary, lineHeight: sp(13.5) * 1.5 }}>
          {String(ticket['description'] ?? '')}
        </Text>
        <View style={{ height: h(16) }} />
        <View
          style={{
            padding: r(14),
            borderRadius: r(14),
            backgroundColor: reply.length > 0 ? withAlpha(AppColors.primary, 0.08) : withAlpha(c.textSecondary, 0.08),
          }}
        >
          <Text style={{ fontSize: sp(12), fontWeight: '700', color: reply.length > 0 ? AppColors.primary : c.textSecondary }}>
            {reply.length > 0 ? 'Support reply' : 'Awaiting reply'}
          </Text>
          <View style={{ height: h(4) }} />
          <Text style={{ fontSize: sp(13.5), color: c.textPrimary, lineHeight: sp(13.5) * 1.5 }}>
            {reply.length > 0 ? reply : 'Our support team will reply here. You will also get a notification.'}
          </Text>
          {reply.length > 0 && formatDate(ticket['respondedAt']).length > 0 && (
            <Text style={{ marginTop: h(6), fontSize: sp(11), color: c.textSecondary }}>{formatDate(ticket['respondedAt'])}</Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function HelpCard({
  icon,
  title,
  subtitle,
  color,
  onTap,
}: {
  icon: string;
  title: string;
  subtitle: string;
  color: string;
  onTap: () => void;
}) {
  const c = usePaletteColors();

  return (
    <Pressable
      onPress={onTap}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        padding: r(20),
        backgroundColor: c.surface,
        borderRadius: r(20),
        borderWidth: 1,
        borderColor: c.border,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ padding: r(12), backgroundColor: withAlpha(color, 0.14), borderRadius: r(14) }}>
        <Icon name={icon} color={color} size={sp(24)} />
      </View>
      <View style={{ width: w(16) }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: sp(16), fontWeight: '800', color: c.textPrimary }}>{title}</Text>
        <View style={{ height: h(4) }} />
        <Text style={{ fontSize: sp(13), color: c.textSecondary }}>{subtitle}</Text>
      </View>
      <Icon name="chevron_right_rounded" color={c.textSecondary} size={sp(22)} />
    </Pressable>
  );
}
