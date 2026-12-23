import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { AppColors } from '../../presentation/branding/app_colors';
/**
 * Cashfree checkout, used when the backend picks Cashfree (admin → 3rd Party).
 *
 * Runs Cashfree's own web checkout (JS SDK v3) inside a WebView, so no extra
 * native package is needed. The result here is only a hint: the caller always
 * asks our backend, which asks Cashfree, whether the money arrived.
 *
 * Mount <CashfreeCheckoutHost /> once at the app root; then
 * `await openCashfreeCheckout({ paymentSessionId, environment })`.
 */
export type CashfreeCheckoutResult = 'completed' | 'failed' | 'cancelled';

interface Request {
  paymentSessionId: string;
  environment: 'production' | 'sandbox';
  resolve: (r: CashfreeCheckoutResult) => void;
}

let show: ((req: Request) => void) | null = null;

export function openCashfreeCheckout({
  paymentSessionId,
  environment,
}: {
  paymentSessionId: string;
  environment?: string | null;
}): Promise<CashfreeCheckoutResult> {
  return new Promise((resolve) => {
    if (show == null || !paymentSessionId) {
      resolve('failed');
      return;
    }
    show({ paymentSessionId, environment: environment === 'production' ? 'production' : 'sandbox', resolve });
  });
}

const page = (sessionId: string, mode: string) => `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="https://sdk.cashfree.com/js/v3/cashfree.js"></script>
<style>html,body{margin:0;height:100%;font-family:sans-serif;display:flex;align-items:center;justify-content:center;color:#666}</style>
</head><body><div id="msg">Opening payment…</div>
<script>
  function send(type, detail){ window.ReactNativeWebView.postMessage(JSON.stringify({ type: type, detail: detail || '' })); }
  try {
    var cashfree = Cashfree({ mode: ${JSON.stringify(mode)} });
    cashfree.checkout({ paymentSessionId: ${JSON.stringify(sessionId)}, redirectTarget: '_modal' }).then(function (r) {
      if (r && r.error) send('failed', r.error.message);
      else if (r && r.paymentDetails) send('completed');
      else send('completed');
    });
  } catch (e) { send('failed', String(e && e.message || e)); }
</script></body></html>`;

export function CashfreeCheckoutHost() {
  const [req, setReq] = useState<Request | null>(null);
  const current = useRef<Request | null>(null);

  useEffect(() => {
    show = (r) => {
      current.current?.resolve('cancelled');
      current.current = r;
      setReq(r);
    };
    return () => {
      show = null;
    };
  }, []);

  const finish = (result: CashfreeCheckoutResult) => {
    const r = current.current;
    current.current = null;
    setReq(null);
    r?.resolve(result);
  };

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(e.nativeEvent.data);
      if (msg?.type === 'completed') finish('completed');
      else if (msg?.type === 'failed') finish(/cancel|closed|dropped/i.test(String(msg.detail)) ? 'cancelled' : 'failed');
    } catch (_) {}
  };

  return (
    <Modal visible={req != null} animationType="slide" onRequestClose={() => finish('cancelled')}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 }}>
          <Text style={{ fontSize: 16, fontWeight: '600' }}>Payment</Text>
          <Pressable onPress={() => finish('cancelled')} hitSlop={12}>
            <Text style={{ fontSize: 15, color: AppColors.primary }}>Close</Text>
          </Pressable>
        </View>
        {req != null && (
          <WebView
            originWhitelist={['*']}
            source={{ html: page(req.paymentSessionId, req.environment), baseUrl: 'https://sdk.cashfree.com' }}
            onMessage={onMessage}
            javaScriptEnabled
            domStorageEnabled
            setSupportMultipleWindows={false}
            startInLoadingState
            renderLoading={() => <ActivityIndicator style={{ flex: 1 }} color={AppColors.primary} />}
            // UPI apps (upi://, intent://, phonepe:// …) open outside the WebView.
            onShouldStartLoadWithRequest={(r) => {
              if (/^(https?|about|data|blob):/i.test(r.url)) return true;
              let url = r.url;
              if (url.startsWith('intent://')) {
                // intent://pay?…#Intent;scheme=upi;package=…;end → upi://pay?…
                const scheme = /[#;]scheme=([^;]+)/.exec(url)?.[1] ?? 'upi';
                url = `${scheme}://${url.slice('intent://'.length).split('#Intent')[0]}`;
              }
              Linking.openURL(url).catch(() => {});
              return false;
            }}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}
