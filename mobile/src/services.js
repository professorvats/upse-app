import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const base = process.env.EXPO_PUBLIC_API_BASE || 'https://quizbattel.com/api/v1';
export const storeBuild = Platform.OS === 'android' && Constants.executionEnvironment !== 'storeClient';

export async function request(path, body, token) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: 'Bearer ' + token }) },
      body: body && JSON.stringify(body), signal: controller.signal,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'The request failed. Please try again.');
    return data;
  } finally { clearTimeout(timer); }
}

const sessionKey = 'quizbattel-profile';
export async function restore() {
  return JSON.parse(await SecureStore.getItemAsync(sessionKey));
}
export async function remember(session) {
  await SecureStore.setItemAsync(sessionKey, JSON.stringify(session));
  return session;
}
export async function signOut(session) {
  await request('/account/logout', {}, session.token);
  await SecureStore.deleteItemAsync(sessionKey);
}
export async function googleLogin(session, webClientId) {
  const { GoogleSignin, isSuccessResponse } = require('@react-native-google-signin/google-signin');
  GoogleSignin.configure({ webClientId });
  await GoogleSignin.hasPlayServices();
  const result = await GoogleSignin.signIn();
  if (!isSuccessResponse(result)) return session;
  return remember(await request('/account/google', { credential: result.data.idToken }, session?.token));
}

let purchases;
export async function offers() {
  const key = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
  if (!storeBuild || !key) return null;
  if (!purchases) {
    purchases = require('react-native-purchases').default;
    purchases.configure({ apiKey: key });
  }
  const [catalog, customer] = await Promise.all([purchases.getOfferings(), purchases.getCustomerInfo()]);
  return { catalog: catalog.current, plus: Boolean(customer.entitlements.active.plus) };
}
export async function purchase(pkg) {
  const customer = pkg ? (await purchases.purchasePackage(pkg)).customerInfo : await purchases.restorePurchases();
  return Boolean(customer.entitlements.active.plus);
}
