import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { saveWorkoutPrefs } from '../../db';
import {
  getNotificationPermissionGranted,
  playRestAlert,
  requestNotificationPermission,
  SOUND_OPTIONS,
  triggerVibration,
  VIBRATION_OPTIONS,
} from '../../services/restAlert';
import { colors } from '../../theme';
import { WorkoutPrefs } from '../../types';

interface Props {
  visible: boolean;
  prefs: WorkoutPrefs;
  onChange: (next: WorkoutPrefs) => void;
  onClose: () => void;
}

export function WorkoutSettingsModal({ visible, prefs, onChange, onClose }: Props) {
  const [notifAllowed, setNotifAllowed] = useState(false);

  useEffect(() => {
    if (!visible) return;
    getNotificationPermissionGranted().then(setNotifAllowed);
  }, [visible]);

  const update = (patch: Partial<WorkoutPrefs>) => {
    const next = { ...prefs, ...patch };
    saveWorkoutPrefs(next);
    onChange(next);
  };

  const toggleNotifs = async (enabled: boolean) => {
    if (enabled) {
      const ok = await requestNotificationPermission();
      setNotifAllowed(ok);
      update({ restNotifications: ok });
    } else {
      update({ restNotifications: false });
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>Ajustes de entreno</Text>
          <Pressable onPress={onClose}>
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <Text style={styles.label}>Escala de esfuerzo por serie</Text>
            <View style={styles.row}>
              {(['RIR', 'RPE'] as const).map((m) => (
                <Pressable
                  key={m}
                  style={[styles.choiceBtn, prefs.effortMode === m && styles.choiceActive]}
                  onPress={() => update({ effortMode: m })}
                >
                  <Text style={[styles.choiceText, prefs.effortMode === m && { color: '#fff' }]}>
                    {m === 'RIR' ? 'RIR (0 – 5)' : 'RPE (6 – 10)'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.hint}>
              {prefs.effortMode === 'RIR'
                ? 'Repeticiones en recámara (ej. 0 = fallo, 1 = te dejaste 1).'
                : 'Esfuerzo percibido (ej. 10 = máximo, 8 = RIR 2).'}
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Sonido al terminar el descanso</Text>
            <View style={styles.optionList}>
              {SOUND_OPTIONS.map((opt) => {
                const active = prefs.restSound === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    style={[styles.optionRow, active && styles.optionRowActive]}
                    onPress={() => {
                      update({ restSound: opt.id });
                      playRestAlert(opt.id, 'apagada');
                    }}
                  >
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color={active ? colors.primary : colors.textDim}
                    />
                    <Text style={[styles.optionText, active && { color: colors.text }]}>{opt.label}</Text>
                    {opt.id !== 'silencio' ? (
                      <Ionicons name="volume-high-outline" size={18} color={colors.textMuted} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.hint}>
              Los tonos personalizados suenan en primer plano en Expo Go y también con la pantalla bloqueada en tu APK compilado.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Patrón de vibración</Text>
            <View style={styles.grid}>
              {VIBRATION_OPTIONS.map((opt) => {
                const active = prefs.restVibration === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    style={[styles.vibChip, active && styles.choiceActive]}
                    onPress={() => {
                      update({ restVibration: opt.id });
                      triggerVibration(opt.id);
                    }}
                  >
                    <Text style={[styles.choiceText, active && { color: '#fff' }]}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Notificación en segundo plano</Text>
                <Text style={styles.hint}>
                  Permiso del sistema: {notifAllowed ? 'Concedido' : 'Pendiente / Denegado'}
                </Text>
              </View>
              <Switch value={prefs.restNotifications} onValueChange={toggleNotifs} />
            </View>
          </View>

          <Pressable
            style={styles.testBtn}
            onPress={() => playRestAlert(prefs.restSound, prefs.restVibration)}
          >
            <Ionicons name="notifications-outline" size={18} color="#fff" />
            <Text style={styles.testBtnText}>Probar sonido + vibración</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: 18 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  hint: { color: colors.textDim, fontSize: 12, lineHeight: 17 },
  row: { flexDirection: 'row', gap: 8 },
  choiceBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
  },
  choiceActive: { backgroundColor: colors.primary },
  choiceText: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  optionList: { gap: 6 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.surfaceAlt,
  },
  optionRowActive: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  optionText: { flex: 1, color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  vibChip: {
    width: '48%',
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  testBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
  },
  testBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});