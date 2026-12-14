import type { AuthMethod, Discovery } from '@open-proactive-agent/protocol';
import * as AuthSession from 'expo-auth-session';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, ErrorText, Field, T } from '../components/ui';
import { devLogin, fetchDiscovery, normalizeDeploymentUrl, oidcExchange } from '../lib/api';
import { proxySignIn, redirectUri } from '../lib/auth';
import { appConfig } from '../lib/config';
import { useSession } from '../lib/session';
import { usePalette } from '../lib/theme';

/**
 * Step 1: point the app at your organization's deployment (type the URL or scan its QR code).
 * Step 2: sign in with whichever methods that deployment offers.
 */
export default function Connect() {
  const p = usePalette();
  const params = useLocalSearchParams<{ url?: string }>();
  const { deployment, setDeployment } = useSession();
  const locked = !!appConfig.lockToUrl;
  const [url, setUrl] = useState(appConfig.lockToUrl || params.url || deployment?.url || appConfig.defaultUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const connect = async (raw: string) => {
    setError(null);
    setBusy(true);
    try {
      const normalized = normalizeDeploymentUrl(raw);
      const discovery = await fetchDiscovery(normalized);
      await setDeployment({ url: normalized, discovery });
      setUrl(normalized);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if ((locked || params.url) && url) connect(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const d = deployment?.discovery;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 6, marginBottom: 8 }}>
            <T size={32} weight="700">{appConfig.name}</T>
            <T muted>Your organization's private agent. It works in the background and checks with you before acting.</T>
          </View>

          {!d ? (
            <Card style={{ gap: 14 }}>
              <T weight="600">Connect to your organization</T>
              <Field
                label="Deployment address"
                placeholder="agents.your-org.edu"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                value={url}
                editable={!locked}
                onChangeText={setUrl}
                onSubmitEditing={() => connect(url)}
                returnKeyType="go"
              />
              <ErrorText error={error} />
              <Button title="Continue" busy={busy} disabled={!url.trim()} onPress={() => connect(url)} />
              {!locked && Platform.OS !== 'web' ? <Button title="Scan QR code" kind="secondary" onPress={() => setScanning(true)} /> : null}
            </Card>
          ) : (
            <SignIn discovery={d} onChangeDeployment={locked ? undefined : () => setDeployment(null)} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={scanning} animationType="slide" onRequestClose={() => setScanning(false)}>
        <Scanner
          onClose={() => setScanning(false)}
          onScanned={(value) => {
            setScanning(false);
            setUrl(value);
            connect(value);
          }}
        />
      </Modal>
    </SafeAreaView>
  );
}

function SignIn({ discovery, onChangeDeployment }: { discovery: Discovery; onChangeDeployment?: () => void }) {
  const p = usePalette();
  return (
    <View style={{ gap: 14 }}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {discovery.logoUrl ? (
          <Image source={{ uri: discovery.logoUrl }} style={{ width: 44, height: 44, borderRadius: 10 }} contentFit="contain" />
        ) : (
          <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: p.accent }} />
        )}
        <View style={{ flex: 1 }}>
          <T size={18} weight="600">{discovery.name}</T>
          <T muted size={13} numberOfLines={1}>{discovery.apiBase}</T>
        </View>
      </Card>
      {discovery.auth.length === 0 ? <T muted>This deployment has no sign-in methods configured.</T> : null}
      {discovery.auth.map((m, i) => (
        <AuthButton key={i} method={m} discovery={discovery} />
      ))}
      {onChangeDeployment ? <Button title="Use a different organization" kind="plain" onPress={onChangeDeployment} /> : null}
    </View>
  );
}

function AuthButton({ method, discovery }: { method: AuthMethod; discovery: Discovery }) {
  if (method.type === 'oidc') return <OidcButton method={method} apiBase={discovery.apiBase} />;
  if (method.type === 'proxy') return <ProxyButton method={method} apiBase={discovery.apiBase} />;
  return <DevLogin label={method.label} apiBase={discovery.apiBase} />;
}

/** OpenID Connect: Authorization Code + PKCE straight against the org's IdP, then hand the ID token to the server. */
function OidcButton({ method, apiBase }: { method: Extract<AuthMethod, { type: 'oidc' }>; apiBase: string }) {
  const { signIn } = useSession();
  const discovery = AuthSession.useAutoDiscovery(method.issuer);
  const redirect = redirectUri();
  const [request, , promptAsync] = AuthSession.useAuthRequest(
    { clientId: method.clientId, scopes: method.scopes, redirectUri: redirect, usePKCE: true, responseType: AuthSession.ResponseType.Code },
    discovery,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    if (!request || !discovery) return;
    setError(null);
    setBusy(true);
    try {
      const result = await promptAsync();
      if (result.type !== 'success') {
        if (result.type === 'error') setError(result.error?.message ?? 'Sign-in failed.');
        return;
      }
      const tokens = await AuthSession.exchangeCodeAsync(
        {
          clientId: method.clientId,
          code: result.params.code,
          redirectUri: redirect,
          extraParams: request.codeVerifier ? { code_verifier: request.codeVerifier } : undefined,
        },
        discovery,
      );
      if (!tokens.idToken) throw new Error('Your identity provider did not return an ID token. Is the "openid" scope enabled?');
      await signIn(await oidcExchange(apiBase, tokens.idToken));
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 6 }}>
      <Button title={method.label} busy={busy} disabled={!request} onPress={go} />
      <ErrorText error={error} />
    </View>
  );
}

/** Identity-aware proxy (Cloudflare Access / WARP, Tailscale, oauth2-proxy...). */
function ProxyButton({ method, apiBase }: { method: Extract<AuthMethod, { type: 'proxy' }>; apiBase: string }) {
  const { signIn } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setError(null);
    setBusy(true);
    try {
      const s = await proxySignIn(apiBase, method.startUrl);
      if (s) await signIn(s);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 6 }}>
      <Button title={method.label} busy={busy} onPress={go} />
      <ErrorText error={error} />
    </View>
  );
}

/** Local development only: the server must have dev auth turned on. */
function DevLogin({ label, apiBase }: { label: string; apiBase: string }) {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setError(null);
    setBusy(true);
    try {
      await signIn(await devLogin(apiBase, email.trim()));
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: 10 }}>
      <T weight="600">{label}</T>
      <T muted size={13}>Development sign-in. Don't use this on a deployment other people use.</T>
      <Field placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <ErrorText error={error} />
      <Button title="Sign in" kind="secondary" busy={busy} disabled={!email.includes('@')} onPress={go} />
    </Card>
  );
}

function Scanner({ onScanned, onClose }: { onScanned: (v: string) => void; onClose: () => void }) {
  const p = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  const [done, setDone] = useState(false);

  if (!permission) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!permission.granted) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: p.bg, padding: 24, gap: 16, justifyContent: 'center' }}>
        <T size={18} weight="600">Camera access</T>
        <T muted>Allow the camera to scan the QR code your organization gave you.</T>
        <Button title="Allow camera" onPress={requestPermission} />
        <Button title="Cancel" kind="plain" onPress={onClose} />
      </SafeAreaView>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={
          done
            ? undefined
            : ({ data }) => {
                setDone(true);
                onScanned(data);
              }
        }
      />
      <SafeAreaView style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: 24 }}>
        <Button title="Cancel" kind="secondary" onPress={onClose} />
      </SafeAreaView>
    </View>
  );
}

function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/Network request failed|Failed to fetch|NetworkError/i.test(msg)) {
    return "Couldn't reach that address. Check it, and whether you need to be on your organization's network or VPN (e.g. Cloudflare WARP).";
  }
  return msg;
}

const styles = StyleSheet.create({
  container: { padding: 24, paddingTop: 48, gap: 20, maxWidth: 560, width: '100%', alignSelf: 'center' },
});
