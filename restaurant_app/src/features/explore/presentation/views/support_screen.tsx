import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../../../../config/theme/app_colors';
import { ApiException } from '../../../../core/network/api_exception';
import { AppRefreshIndicator } from '../../../../core/widgets/app_refresh_indicator';
import { read, useProviderRef, useWatch } from '../../../../core/state/riverpod';
import { Colors, withAlpha } from '../../../../presentation/branding/app_colors';
import { useAppTheme, type AppThemeData } from '../../../../presentation/branding/app_theme';
import { Icon } from '../../../../ui/Icon';
import { insertOverlay, showModalBottomSheet, showSnackBar } from '../../../../ui/overlay';
import { router } from '../../../../ui/router';
import { Text, TextInput } from '../../../../ui/Text';
import { supportRepositoryProvider } from '../../../support/data/support_repository';
import type { SupportTicketModel } from '../../../support/domain/support_ticket_model';
import { supportControllerProvider } from '../../../support/presentation/controllers/support_controller';

const _categories = ['orders', 'payments', 'menu', 'restaurant', 'technical', 'other'];
const _priorities = ['low', 'medium', 'high'];

function _statusColor(status: string): string {
  switch (status) {
    case 'resolved':
      return Colors.green;
    case 'in-progress':
      return Colors.blue;
    default:
      return AppColors.warning;
  }
}

function _statusLabel(status: string): string {
  switch (status) {
    case 'resolved':
      return 'Resolved';
    case 'in-progress':
      return 'In progress';
    case 'closed':
      return 'Closed';
    default:
      return 'Open';
  }
}

function _formatDate(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function SupportScreen() {
  const ref = useProviderRef();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const ticketsAsync = useWatch(supportControllerProvider);

  const [category, setCategory] = useState<string | null>(null);
  const [priority, setPriority] = useState('medium');
  const [issueType, setIssueType] = useState('');
  const [subject, setSubject] = useState('');
  const [orderRef, setOrderRef] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const onSurface = theme.colorScheme.onSurface;
  const secondary = theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;

  const showError = (message: string) => {
    showSnackBar({ message, backgroundColor: AppColors.error });
  };

  const submit = async () => {
    if (category == null) {
      showError('Please select a category.');
      return;
    }
    if (issueType.trim().length === 0) {
      showError('Please describe the issue type.');
      return;
    }

    setIsSubmitting(true);
    try {
      await ref.read(supportControllerProvider.notifier).createTicket({
        category,
        issueType: issueType.trim(),
        subject: subject.trim(),
        description: description.trim(),
        orderRef: orderRef.trim(),
        priority,
      });
      if (mountedRef.current) {
        setIssueType('');
        setSubject('');
        setOrderRef('');
        setDescription('');
        setCategory(null);
        setPriority('medium');
        showSnackBar({ message: 'Support ticket submitted.' });
      }
    } catch (e) {
      showError(e instanceof ApiException ? e.message : 'Failed to submit ticket. Please try again.');
    } finally {
      if (mountedRef.current) setIsSubmitting(false);
    }
  };

  /**
   * The ticket in full, refreshed from the server so a reply sent while the
   * list was open still shows.
   */
  const openTicket = async (ticket: SupportTicketModel) => {
    await showModalBottomSheet<void>({
      isScrollControlled: true,
      showDragHandle: true,
      builder: () => <TicketSheet ticket={ticket} />,
    });
    // The reply or status may have changed while the sheet was open.
    if (mountedRef.current) void ref.read(supportControllerProvider.notifier).refresh();
  };

  const statCard = (title: string, count: string, icon: string, iconColor: string) => (
    <View
      key={title}
      style={{
        width: (screenWidth - 32 - 36) / 4,
        paddingVertical: 12,
        paddingHorizontal: 8,
        backgroundColor: theme.cardColor,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.3),
        alignItems: 'center',
      }}
    >
      <Icon name={icon} size={24} color={iconColor} />
      <View style={{ height: 8 }} />
      <Text style={{ textAlign: 'center', fontSize: 10, color: secondary }}>{title}</Text>
      <View style={{ height: 4 }} />
      <Text style={{ fontWeight: '700', fontSize: 16, color: onSurface }}>{count}</Text>
    </View>
  );

  const statsRow = (tickets: SupportTicketModel[]) => {
    const open = tickets.filter((t) => t.status === 'open').length;
    const inProgress = tickets.filter((t) => t.status === 'in-progress').length;
    const resolved = tickets.filter((t) => t.status === 'resolved').length;
    return (
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {statCard('Total', `${tickets.length}`, 'confirmation_number_outlined', AppColors.primary)}
        {statCard('Open', `${open}`, 'lock_open_outlined', AppColors.warning)}
        {statCard('In progress', `${inProgress}`, 'autorenew', Colors.blue)}
        {statCard('Resolved', `${resolved}`, 'check_circle_outline', Colors.green)}
      </View>
    );
  };

  const chatWithSupportCard = (
    <Pressable
      // RN: Navigator.push(MaterialPageRoute(ChatScreen(peerRole: 'ADMIN', title: 'Support'))).
      onPress={() => void router.push('/chat', { peerRole: 'ADMIN', title: 'Support' })}
      style={{
        width: '100%',
        padding: 14,
        backgroundColor: AppColors.primarySurfaceSoft,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: withAlpha(AppColors.primary, 0.3),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <Icon name="chat_bubble_outline_rounded" color={AppColors.primary} />
      <View style={{ width: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', fontSize: 14, color: onSurface }}>Chat with Support</Text>
        <View style={{ height: 2 }} />
        <Text style={{ fontSize: 12, color: secondary }}>Message our support desk directly</Text>
      </View>
      <Icon name="chevron_right_rounded" color={AppColors.primary} />
    </Pressable>
  );

  const ticketCard = (ticket: SupportTicketModel) => {
    const statusColor = _statusColor(ticket.status);
    // Tapping a ticket opens it with the support team's reply; the card used
    // to be a plain box that did nothing.
    return (
      <Pressable
        onPress={() => void openTicket(ticket)}
        style={{
          width: '100%',
          padding: 14,
          backgroundColor: theme.cardColor,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: withAlpha(theme.dividerColor, 0.3),
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ flex: 1, fontWeight: '700', fontSize: 14, color: onSurface }}>
            {ticket.subject.length > 0 ? ticket.subject : ticket.issueType}
          </Text>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              backgroundColor: withAlpha(statusColor, 0.1),
              borderRadius: 10,
            }}
          >
            <Text style={{ color: statusColor, fontSize: 11, fontWeight: '700' }}>{_statusLabel(ticket.status)}</Text>
          </View>
        </View>
        <View style={{ height: 4 }} />
        <Text style={{ fontSize: 12, color: withAlpha(onSurface, 0.6) }}>
          {`${ticket.category} • ${ticket.priority} priority`}
        </Text>
        {ticket.hasReply && (
          <>
            <View style={{ height: 8 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Icon name="reply_rounded" size={14} color={AppColors.primary} />
              <View style={{ width: 4 }} />
              <Text
                numberOfLines={1}
                style={{ flex: 1, fontSize: 12, fontWeight: '600', color: AppColors.primary }}
              >
                {`Support replied: ${ticket.adminResponse}`}
              </Text>
            </View>
          </>
        )}
      </Pressable>
    );
  };

  const textField = (value: string, onChange: (v: string) => void, hint: string, maxLines = 1) => (
    <View
      style={{
        backgroundColor: theme.cardColor,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.5),
      }}
    >
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={hint}
        placeholderTextColor={secondary}
        multiline={maxLines > 1}
        numberOfLines={maxLines}
        style={{
          paddingHorizontal: 16,
          paddingVertical: 14,
          fontSize: 16,
          color: onSurface,
          minHeight: maxLines > 1 ? 14 * 2 + maxLines * 24 : undefined,
          textAlignVertical: maxLines > 1 ? 'top' : 'center',
        }}
      />
    </View>
  );

  const tickets = ticketsAsync.value;

  return (
    <View style={{ flex: 1, backgroundColor: theme.scaffoldBackgroundColor }}>
      {/* AppBar */}
      <View style={{ paddingTop: insets.top, backgroundColor: theme.scaffoldBackgroundColor }}>
        <View style={{ height: 56, flexDirection: 'row', alignItems: 'center' }}>
          <Pressable
            onPress={() => {
              if (router.canPop()) router.pop();
            }}
            style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="arrow_back" color={onSurface} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: onSurface, fontWeight: '700', fontSize: 18 }}>Support</Text>
            <Text style={{ color: AppColors.textSecondaryLight, fontSize: 13 }}>Create or check ticket status</Text>
          </View>
        </View>
      </View>

      {/* Pull down to see new replies from support. */}
      <AppRefreshIndicator
        onRefresh={() => ref.read(supportControllerProvider.notifier).refresh()}
        child={
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 16, paddingBottom: 16 + insets.bottom }}
            keyboardShouldPersistTaps="handled"
            alwaysBounceVertical
          >
            <Text style={{ fontWeight: '700', fontSize: 16, color: onSurface }}>Help and Support</Text>
            <View style={{ height: 16 }} />
            {ticketsAsync.when({
              loading: () => (
                <View style={{ alignItems: 'center' }}>
                  <View style={{ padding: 16 }}>
                    <ActivityIndicator color={theme.colorScheme.primary} size="large" />
                  </View>
                </View>
              ),
              error: (error) => (
                <Text>{error instanceof ApiException ? error.message : 'Failed to load tickets.'}</Text>
              ),
              data: (list) => statsRow(list),
            })}
            <View style={{ height: 32 }} />
            {chatWithSupportCard}
            <View style={{ height: 32 }} />
            <Text style={{ fontWeight: '700', fontSize: 16, color: onSurface }}>Raise support ticket</Text>
            <View style={{ height: 16 }} />
            <Dropdown
              hint="Category"
              value={category}
              items={_categories}
              onChanged={(v) => setCategory(v)}
              theme={theme}
            />
            <View style={{ height: 16 }} />
            <Dropdown
              hint="Priority"
              value={priority}
              items={_priorities}
              onChanged={(v) => setPriority(v ?? 'medium')}
              theme={theme}
            />
            <View style={{ height: 16 }} />
            {textField(issueType, setIssueType, 'Issue type')}
            <View style={{ height: 16 }} />
            {textField(subject, setSubject, 'Short subject')}
            <View style={{ height: 16 }} />
            {textField(orderRef, setOrderRef, 'Order id (optional)')}
            <View style={{ height: 16 }} />
            {textField(description, setDescription, 'Description', 4)}
            <View style={{ height: 32 }} />
            <Pressable
              onPress={isSubmitting ? undefined : () => void submit()}
              disabled={isSubmitting}
              style={{
                width: '100%',
                height: 48,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                // Material's disabled ElevatedButton fill.
                backgroundColor: isSubmitting ? withAlpha(onSurface, 0.12) : AppColors.primary,
              }}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color={Colors.white} style={{ width: 20, height: 20 }} />
              ) : (
                <Text style={{ fontWeight: '700', fontSize: 16, color: Colors.white }}>Submit Ticket</Text>
              )}
            </Pressable>
            <View style={{ height: 32 }} />
            {tickets != null && tickets.length > 0 && (
              <>
                <Text style={{ fontWeight: '700', fontSize: 16, color: onSurface }}>Your tickets</Text>
                <View style={{ height: 16 }} />
                {tickets.map((ticket) => (
                  <React.Fragment key={ticket.id}>
                    {ticketCard(ticket)}
                    <View style={{ height: 12 }} />
                  </React.Fragment>
                ))}
              </>
            )}
          </ScrollView>
        }
      />
    </View>
  );
}

/** FutureBuilder(future: repository.get(id), initialData: ticket). */
function TicketSheet({ ticket }: { ticket: SupportTicketModel }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [t, setT] = useState<SupportTicketModel>(ticket);
  const [waiting, setWaiting] = useState(true);

  useEffect(() => {
    let alive = true;
    // RN: the sheet lives in the root overlay host, so it reads the app-wide container.
    read(supportRepositoryProvider)
      .get(ticket.id)
      .then((fresh) => {
        if (alive) setT(fresh);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setWaiting(false);
      });
    return () => {
      alive = false;
    };
  }, [ticket.id]);

  const muted = withAlpha(theme.colorScheme.onSurface, 0.6);
  const section = (title: string, body: string) => (
    <View key={title} style={{ paddingTop: 16 }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: muted }}>{title}</Text>
      <View style={{ height: 4 }} />
      <Text style={{ fontSize: 14 }}>{body}</Text>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={{ paddingLeft: 20, paddingRight: 20, paddingTop: 0, paddingBottom: 24 + insets.bottom }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: 18, fontWeight: '700' }}>
          {t.subject.length > 0 ? t.subject : t.issueType}
        </Text>
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 4,
            backgroundColor: withAlpha(_statusColor(t.status), 0.1),
            borderRadius: 10,
          }}
        >
          <Text style={{ color: _statusColor(t.status), fontSize: 12, fontWeight: '700' }}>
            {_statusLabel(t.status)}
          </Text>
        </View>
      </View>
      <View style={{ height: 4 }} />
      <Text style={{ fontSize: 12, color: muted }}>
        {`${t.category} • ${t.priority} priority • ${_formatDate(t.createdAt)}`}
      </Text>
      {t.issueType.length > 0 && section('Issue', t.issueType)}
      {t.orderRef.length > 0 && section('Order', t.orderRef)}
      {t.description.length > 0 && section('Your message', t.description)}
      <View style={{ height: 20 }} />
      <View
        style={{
          width: '100%',
          padding: 14,
          backgroundColor: withAlpha(AppColors.primary, 0.06),
          borderRadius: 12,
          borderWidth: 1,
          borderColor: withAlpha(AppColors.primary, 0.25),
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: '700', color: AppColors.primary }}>Reply from support</Text>
        <View style={{ height: 6 }} />
        <Text style={[{ fontSize: 14 }, t.hasReply ? null : { color: muted }]}>
          {t.hasReply ? t.adminResponse : 'No reply yet. We will update this ticket soon.'}
        </Text>
        {t.hasReply && t.updatedAt != null && (
          <>
            <View style={{ height: 6 }} />
            <Text style={{ fontSize: 11, color: muted }}>{_formatDate(t.updatedAt)}</Text>
          </>
        )}
      </View>
      {waiting && (
        <View style={{ paddingTop: 12 }}>
          <LinearProgressIndicator color={theme.colorScheme.primary} />
        </View>
      )}
    </ScrollView>
  );
}

/** Indeterminate `LinearProgressIndicator(minHeight: 2)`. */
function LinearProgressIndicator({ color }: { color: string }) {
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(x, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [x]);
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ height: 2, overflow: 'hidden', backgroundColor: withAlpha(color, 0.24) }}
    >
      <Animated.View
        style={{
          height: 2,
          width: w * 0.4,
          backgroundColor: color,
          transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-w * 0.4, w] }) }],
        }}
      />
    </View>
  );
}

/** `DropdownButton` (hidden underline, isExpanded) in a bordered card. */
function Dropdown({
  hint,
  value,
  items,
  onChanged,
  theme,
}: {
  hint: string;
  value: string | null;
  items: string[];
  onChanged: (v: string | null) => void;
  theme: AppThemeData;
}) {
  const anchor = useRef<View>(null);
  const secondary = theme.isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight;
  const onSurface = theme.colorScheme.onSurface;

  const open = () => {
    anchor.current?.measureInWindow((x, y, width) => {
      // Material opens the menu over the button, the selected item aligned with it.
      const selectedIndex = Math.max(0, value == null ? 0 : items.indexOf(value));
      const top = Math.max(8, y - 8 - selectedIndex * 48);
      insertOverlay((close) => (
        <Pressable style={StyleSheet.absoluteFill} onPress={close}>
          <View
            style={{
              position: 'absolute',
              top,
              left: x,
              width,
              paddingVertical: 8,
              backgroundColor: theme.isDark ? '#2B2930' : Colors.white,
              borderRadius: 4,
              elevation: 8,
              shadowColor: '#000',
              shadowOpacity: 0.2,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 4 },
            }}
          >
            {items.map((v) => (
              <Pressable
                key={v}
                onPress={() => {
                  close();
                  onChanged(v);
                }}
                style={{ height: 48, justifyContent: 'center', paddingHorizontal: 16 }}
              >
                <Text style={{ color: onSurface }}>{v}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      ));
    });
  };

  return (
    <View
      ref={anchor}
      style={{
        paddingHorizontal: 16,
        paddingVertical: 4,
        backgroundColor: theme.cardColor,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: withAlpha(theme.dividerColor, 0.5),
      }}
    >
      <Pressable onPress={open} style={{ height: 48, flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: value == null ? secondary : onSurface }}>{value ?? hint}</Text>
        <Icon name="keyboard_arrow_down" color={secondary} />
      </Pressable>
    </View>
  );
}
