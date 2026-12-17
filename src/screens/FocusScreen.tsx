import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, Vibration, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addFocusSession, deleteFocusSession, getFocusSessions } from '../db';
import { colors } from '../theme';
import { FocusSession } from '../types';
import { formatDuration, formatShortDate, getLocalDateKey } from '../utils';

const PRESETS = [25, 45, 60, 5];

export function FocusScreen({ onRunningChange }: { onRunningChange: (running: boolean) => void }) {
  const [selectedMin, setSelectedMin] = useState(25);
  const [label, setLabel] = useState('');
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [endAtMs, setEndAtMs] = useState<number | null>(null);
  const [sessions, setSessions] = useState<FocusSession[]>([]);

  const refresh = () => setSessions(getFocusSessions(30));

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    onRunningChange(endAtMs !== null);
  }, [endAtMs, onRunningChange]);

  useEffect(() => {
    if (!endAtMs) return;
    const id = setInterval(() => {
      const left = Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000));
      setRemainingSec(left);
      if (left === 0) {
        setEndAtMs(null);
        Vibration.vibrate([0, 350, 150, 350]);
        if (selectedMin >= 10) {
          addFocusSession(getLocalDateKey(), label, selectedMin);
          refresh();
        }
        setRemainingSec(selectedMin * 60);
      }
    }, 500);
    return () => clearInterval(id);
  }, [endAtMs, selectedMin, label]);

  const todayMinutes = useMemo(() => {
    const today = getLocalDateKey();
    return sessions
      .filter((s) => s.date_key === today)
      .reduce((acc, s) => acc + s.duration_min, 0);
  }, [sessions]);

  const selectPreset = (m: number) => {
    setEndAtMs(null);
    setSelectedMin(m);
    setRemainingSec(m * 60);
  };

  const toggleRun = () => {
    if (endAtMs) {
      setRemainingSec(Math.max(1, Math.ceil((endAtMs - Date.now()) / 1000)));
      setEndAtMs(null);
    } else {
      setEndAtMs(Date.now() + remainingSec * 1000);
    }
  };

  const reset = () => {
    setEndAtMs(null);
    setRemainingSec(selectedMin * 60);
  };

  const savePartial = () => {
    const elapsedMin = Math.floor((selectedMin * 60 - remainingSec) / 60);
    if (elapsedMin < 1) return;
    addFocusSession(getLocalDateKey(), label, elapsedMin);
    reset();
    refresh();
  };

  return (
    <View style={styles.root}>
      <View style={styles.topHeader}>
        <Text style={styles.screenTitle}>Foco</Text>
        <Text style={styles.todayBadge}>{todayMinutes} min hoy</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.timerCard}>
          <View style={styles.presetRow}>
            {PRESETS.map((m) => (
              <Pressable
                key={m}
                style={[styles.presetBtn, selectedMin === m && styles.presetActive]}
                onPress={() => selectPreset(m)}
              >
                <Text style={[styles.presetText, selectedMin === m && { color: '#fff' }]}>
                  {m === 5 ? '5 min desc' : `${m} min`}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.clock}>{formatDuration(remainingSec)}</Text>

          <TextInput
            style={styles.input}
            placeholder="¿En qué te vas a enfocar?"
            placeholderTextColor={colors.textDim}
            value={label}
            onChangeText={setLabel}
          />

          <View style={styles.controlRow}>
            <Pressable style={styles.ctrlGhost} onPress={reset}>
              <Ionicons name="refresh" size={20} color={colors.textMuted} />
            </Pressable>
            <Pressable style={styles.ctrlMain} onPress={toggleRun}>
              <Ionicons name={endAtMs ? 'pause' : 'play'} size={22} color="#fff" />
              <Text style={styles.ctrlMainText}>{endAtMs ? 'Pausar' : 'Empezar'}</Text>
            </Pressable>
            <Pressable style={styles.ctrlGhost} onPress={savePartial}>
              <Ionicons name="bookmark-outline" size={20} color={colors.primary} />
            </Pressable>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Sesiones recientes</Text>
        {sessions.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="timer-outline" size={32} color={colors.textDim} />
            <Text style={styles.emptyText}>Completa tu primer bloque para verlo registrado aquí.</Text>
          </View>
        ) : (
          sessions.map((s) => (
            <View key={s.id} style={styles.sessionCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sessionLabel}>{s.label}</Text>
                <Text style={styles.sessionSub}>
                  {formatShortDate(s.date_key)} · {s.duration_min} min
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  deleteFocusSession(s.id);
                  refresh();
                }}
                hitSlop={8}
              >
                <Ionicons name="trash-outline" size={18} color={colors.textDim} />
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  screenTitle: { color: colors.text, fontSize: 28, fontWeight: '700' },
  todayBadge: {
    color: colors.purple,
    backgroundColor: 'rgba(168, 85, 247, 0.16)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    fontSize: 13,
    fontWeight: '700',
  },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 40, gap: 14 },
  timerCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    gap: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  presetRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' },
  presetBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceAlt,
  },
  presetActive: { backgroundColor: colors.purple },
  presetText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  clock: { color: colors.text, fontSize: 64, fontWeight: '800', fontVariant: ['tabular-nums'] },
  input: {
    width: '100%',
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    textAlign: 'center',
  },
  controlRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ctrlGhost: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.purple,
    paddingHorizontal: 28,
    height: 48,
    borderRadius: 24,
  },
  ctrlMainText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  sectionTitle: { color: colors.textMuted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 24,
  },
  emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  sessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sessionLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  sessionSub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
});