// Notifications push du navigateur : autorisation, abonnement et enregistrement côté Supabase.
import { C } from '../core.js';
import { db } from '../db.js';

const key = s => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!C.VAPID_PUBLIC_KEY;

/** Active le push sur cet appareil (demande l'autorisation si besoin). */
export async function enablePush() {
  if (!pushSupported()) throw new Error('Notifications push non disponibles sur cet appareil');
  if (await Notification.requestPermission() !== 'granted') throw new Error('Autorisation refusée : activez-la dans les réglages du navigateur');
  const reg = await navigator.serviceWorker.ready, sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(C.VAPID_PUBLIC_KEY) }), j = sub.toJSON();
  await db.rpc('enregistrer_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  localStorage.pishop_push = '1';
}
/** Désactive le push sur cet appareil. */
export async function disablePush() {
  localStorage.removeItem('pishop_push');
  try { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) { await db.rpc('supprimer_push', { p_endpoint: s.endpoint }); await s.unsubscribe(); } } catch { }
}
