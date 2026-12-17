import { Platform, Vibration } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';
import * as Notifications from 'expo-notifications';
import { RestSoundId, RestVibrationId } from '../types';
import * as Haptics from 'expo-haptics';

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
} catch {
  // Evita fallos en entornos sin soporte de notificaciones
}

const SOUND_ASSETS: Record<'pitido' | 'campana' | 'pulso', number> = {
  pitido: require('../../assets/sounds/pitido.wav'),
  campana: require('../../assets/sounds/campana.wav'),
  pulso: require('../../assets/sounds/pulso.wav'),
};

export const SOUND_OPTIONS: Array<{ id: RestSoundId; label: string }> = [
  { id: 'campana', label: 'Campana' },
  { id: 'pitido', label: 'Pitido doble' },
  { id: 'pulso', label: 'Acorde pulso' },
  { id: 'sistema', label: 'Tono del sistema' },
  { id: 'silencio', label: 'Silencio' },
];

export const VIBRATION_OPTIONS: Array<{ id: RestVibrationId; label: string }> = [
  { id: 'doble', label: 'Doble' },
  { id: 'corto', label: 'Corto' },
  { id: 'largo', label: 'Largo' },
  { id: 'apagada', label: 'Sin vibración' },
];

const VIBRATION_PATTERNS: Record<Exclude<RestVibrationId, 'apagada'>, number[]> = {
  corto: [0, 220],
  doble: [0, 260, 120, 260],
  largo: [0, 650],
};

const playerCache: Partial<Record<'pitido' | 'campana' | 'pulso', AudioPlayer>> = {};
let audioReady = false;
let currentNotifId: string | null = null;

async function ensureAudioMode(): Promise<void> {
  if (audioReady) return;
  try {
    await setAudioModeAsync({ playsInSilentMode: true });
    audioReady = true;
  } catch {
    // Continuar sin bloquear
  }
}

export function triggerVibration(vibId: RestVibrationId): void {
  if (vibId === 'apagada') return;

  Vibration.cancel();
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});

  if (vibId === 'corto') {
    Vibration.vibrate(250);
  } else if (vibId === 'largo') {
    Vibration.vibrate(650);
  } else {
    Vibration.vibrate(VIBRATION_PATTERNS.doble);
  }
}

export async function playSoundOnly(soundId: RestSoundId): Promise<void> {
  if (soundId === 'silencio' || soundId === 'sistema') return;
  try {
    await ensureAudioMode();
    let player = playerCache[soundId];
    if (!player) {
      player = createAudioPlayer(SOUND_ASSETS[soundId]);
      playerCache[soundId] = player;
    }
    await Promise.resolve(player.seekTo(0));
    player.play();
  } catch {
    // Fallback silencioso si el audio falla
  }
}

export async function playRestAlert(soundId: RestSoundId, vibId: RestVibrationId): Promise<void> {
  triggerVibration(vibId);
  if (soundId === 'sistema') {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Descanso terminado',
          body: 'Hora de tu siguiente serie.',
          sound: 'default',
        },
        trigger: null,
      });
    } catch {
      // Sin permiso de notificación
    }
    return;
  }
  await playSoundOnly(soundId);
}

export async function getNotificationPermissionGranted(): Promise<boolean> {
  try {
    const res = await Notifications.getPermissionsAsync();
    return res.granted;
  } catch {
    return false;
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const req = await Notifications.requestPermissionsAsync();
    return req.granted;
  } catch {
    return false;
  }
}

async function ensureChannel(soundId: RestSoundId, vibId: RestVibrationId): Promise<string> {
  const channelId = `pulso-rest-${soundId}-${vibId}`;
  if (Platform.OS !== 'android') return channelId;

  const soundValue =
    soundId === 'silencio'
      ? null
      : soundId === 'sistema'
      ? 'default'
      : `${soundId}.wav`;

  await Notifications.setNotificationChannelAsync(channelId, {
    name: `Descanso (${soundId})`,
    importance: Notifications.AndroidImportance.HIGH,
    sound: soundValue,
    enableVibrate: vibId !== 'apagada',
    vibrationPattern: vibId === 'apagada' ? undefined : VIBRATION_PATTERNS[vibId],
  });
  return channelId;
}

export async function cancelRestNotification(): Promise<void> {
  if (!currentNotifId) return;
  const id = currentNotifId;
  currentNotifId = null;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // Ya disparada o cancelada
  }
}

export async function scheduleRestNotification(
  seconds: number,
  soundId: RestSoundId,
  vibId: RestVibrationId,
  bodyText: string
): Promise<void> {
  await cancelRestNotification();
  if (seconds <= 0) return;
  try {
    const granted = await requestNotificationPermission();
    if (!granted) return;

    const channelId = await ensureChannel(soundId, vibId);
    const notifSound =
      soundId === 'silencio'
        ? false
        : soundId === 'sistema'
        ? 'default'
        : `${soundId}.wav`;

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Descanso terminado',
        body: bodyText,
        sound: notifSound,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, Math.round(seconds)),
        repeats: false,
        ...(Platform.OS === 'android' ? { channelId } : {}),
      },
    });
    currentNotifId = id;
  } catch {
    // Si falla en Expo Go, el temporizador en primer plano sigue funcionando
  }
}