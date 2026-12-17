import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ProgressChart } from '../../components/ProgressChart';
import {
  deleteExercise,
  getExerciseHistory,
  getExerciseUsage,
  updateExercise,
} from '../../db';
import { colors } from '../../theme';
import { Exercise, ExerciseHistorySession, ExerciseStats, SetType } from '../../types';
import { calcE1RM, formatDayMonth, formatWeight } from '../../utils';

const MUSCLE_GROUPS = ['Pecho', 'Espalda', 'Pierna', 'Hombro', 'Brazo', 'Core', 'Otros'];
const SET_TYPE_COLOR: Record<SetType, string> = {
  N: colors.text,
  T: colors.primary,
  W: colors.warning,
  F: colors.danger,
};

interface Props {
  exercise: Exercise | null;
  onClose: () => void;
  onChanged: () => void;
}

export function ExerciseDetailModal({ exercise, onClose, onChanged }: Props) {
  const [metric, setMetric] = useState<'e1rm' | 'weight' | 'volume'>('e1rm');
  const [stats, setStats] = useState<ExerciseStats>({
    totalSessions: 0,
    bestWeight: 0,
    bestE1rm: 0,
    bestSetVolume: 0,
  });
  const [sessions, setSessions] = useState<ExerciseHistorySession[]>([]);

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editGroup, setEditGroup] = useState('Pecho');

  useEffect(() => {
    if (!exercise) return;
    const data = getExerciseHistory(exercise.id);
    setStats(data.stats);
    setSessions(data.sessions);
    setEditName(exercise.name);
    setEditGroup(exercise.muscle_group);
    setEditing(false);
  }, [exercise]);

  const chartPoints = useMemo(() => {
    const chrono = [...sessions].reverse();
    return chrono
      .map((s) => {
        const value =
          metric === 'e1rm' ? s.best_e1rm : metric === 'weight' ? s.max_weight : s.total_volume;
        return {
          label: formatDayMonth(s.finished_at),
          value,
          detail: `${formatDayMonth(s.finished_at)} · ${s.routine_name}`,
        };
      })
      .filter((p) => p.value > 0);
  }, [sessions, metric]);

  const handleSaveEdit = () => {
    if (!exercise) return;
    const res = updateExercise(exercise.id, editName, editGroup);
    if (!res.ok) {
      Alert.alert('No se pudo actualizar', res.error);
      return;
    }
    setEditing(false);
    onChanged();
    onClose();
  };

  const handleDelete = () => {
    if (!exercise) return;
    const usage = getExerciseUsage(exercise.id);
    const extra =
      usage.routines > 0
        ? ` Se quitará de ${usage.routines} rutina(s).`
        : '';
    const histMsg =
      usage.sessions > 0
        ? ` Tu historial pasado (${usage.sessions} sesiones) seguirá visible.`
        : '';
    Alert.alert(
      'Eliminar ejercicio',
      `¿Borrar "${exercise.name}" del catálogo?${extra}${histMsg}`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar',
          style: 'destructive',
          onPress: () => {
            deleteExercise(exercise.id);
            onChanged();
            onClose();
          },
        },
      ]
    );
  };

  return (
    <Modal visible={exercise !== null} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              {exercise?.name}
            </Text>
            <Text style={styles.sub}>{exercise?.muscle_group}</Text>
          </View>
          <Pressable style={styles.iconBtn} onPress={() => setEditing((v) => !v)}>
            <Ionicons name="create-outline" size={20} color={colors.textMuted} />
          </Pressable>
          <Pressable style={styles.iconBtn} onPress={handleDelete}>
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </Pressable>
          <Pressable style={styles.iconBtn} onPress={onClose}>
            <Ionicons name="close" size={24} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {editing ? (
            <View style={styles.editCard}>
              <Text style={styles.sectionLabel}>Editar ejercicio</Text>
              <TextInput
                style={styles.input}
                value={editName}
                onChangeText={setEditName}
                placeholder="Nombre del ejercicio"
                placeholderTextColor={colors.textDim}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {MUSCLE_GROUPS.map((g) => (
                  <Pressable
                    key={g}
                    style={[styles.groupChip, editGroup === g && styles.groupChipActive]}
                    onPress={() => setEditGroup(g)}
                  >
                    <Text style={[styles.groupText, editGroup === g && { color: '#fff' }]}>{g}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable style={[styles.btn, styles.btnGhost]} onPress={() => setEditing(false)}>
                  <Text style={styles.btnGhostText}>Cancelar</Text>
                </Pressable>
                <Pressable style={[styles.btn, styles.btnPrimary]} onPress={handleSaveEdit}>
                  <Text style={styles.btnPrimaryText}>Guardar</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          <View style={styles.statsGrid}>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{formatWeight(stats.bestE1rm)} kg</Text>
              <Text style={styles.statLbl}>Mejor e1RM</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{formatWeight(stats.bestWeight)} kg</Text>
              <Text style={styles.statLbl}>Peso máx</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{stats.bestSetVolume} kg</Text>
              <Text style={styles.statLbl}>Mejor serie</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{stats.totalSessions}</Text>
              <Text style={styles.statLbl}>Sesiones</Text>
            </View>
          </View>

          <View style={styles.segment}>
            {(
              [
                ['e1rm', 'e1RM (Epley)'],
                ['weight', 'Peso máx'],
                ['volume', 'Volumen'],
              ] as const
            ).map(([k, lbl]) => (
              <Pressable
                key={k}
                style={[styles.segBtn, metric === k && styles.segActive]}
                onPress={() => setMetric(k)}
              >
                <Text style={[styles.segText, metric === k && styles.segTextActive]}>{lbl}</Text>
              </Pressable>
            ))}
          </View>

          <ProgressChart
            points={chartPoints}
            unit="kg"
            accentColor={metric === 'e1rm' ? colors.purple : metric === 'weight' ? colors.primary : colors.success}
          />

          <Text style={styles.sectionLabel}>Historial ({sessions.length})</Text>

          {sessions.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>Aún no hay registros de este ejercicio.</Text>
            </View>
          ) : (
            sessions.map((s) => (
              <View key={s.session_id} style={styles.sessionCard}>
                <View style={styles.sessionHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sessionTitle}>{s.routine_name}</Text>
                    <Text style={styles.sessionDate}>{formatDayMonth(s.finished_at)}</Text>
                  </View>
                  <Text style={styles.e1rmBadge}>e1RM {formatWeight(s.best_e1rm)} kg</Text>
                </View>

                {s.exercise_notes ? (
                  <Text style={styles.exNote}>“{s.exercise_notes}”</Text>
                ) : null}

                {s.sets.map((st, idx) => {
                  const e1 = st.set_type === 'W' ? 0 : calcE1RM(st.weight_kg, st.reps);
                  return (
                    <View key={st.id} style={styles.setRow}>
                      <Text style={[styles.setType, { color: SET_TYPE_COLOR[st.set_type] }]}>
                        {st.set_type === 'N' ? `#${idx + 1}` : st.set_type}
                      </Text>
                      <Text style={styles.setVal}>
                        {formatWeight(st.weight_kg)} kg × {st.reps}
                        {st.effort !== null ? ` · ${st.effort_type ?? 'RIR'} ${st.effort}` : ''}
                      </Text>
                      <Text style={styles.setE1rm}>{e1 > 0 ? `${formatWeight(e1)}` : '—'}</Text>
                    </View>
                  );
                })}
                {s.sets.some((x) => x.notes) ? (
                  <View style={styles.setNotesBlock}>
                    {s.sets
                      .filter((x) => x.notes)
                      .map((x, idx) => (
                        <Text key={`n-${x.id}`} style={styles.setNoteTxt}>
                          Serie {idx + 1}: {x.notes}
                        </Text>
                      ))}
                  </View>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: 18 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  sub: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
  iconBtn: { padding: 7 },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  editCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  input: {
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  groupChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.surfaceAlt,
  },
  groupChipActive: { backgroundColor: colors.primary },
  groupText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  btn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  btnGhost: { backgroundColor: colors.surfaceAlt },
  btnGhostText: { color: colors.textMuted, fontWeight: '700', fontSize: 13 },
  btnPrimary: { backgroundColor: colors.primary },
  btnPrimaryText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statBox: {
    width: '48.5%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statVal: { color: colors.text, fontSize: 18, fontWeight: '800' },
  statLbl: { color: colors.textDim, fontSize: 11, marginTop: 2, fontWeight: '600' },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 3,
  },
  segBtn: { flex: 1, paddingVertical: 7, borderRadius: 8, alignItems: 'center' },
  segActive: { backgroundColor: colors.surfaceAlt },
  segText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  segTextActive: { color: colors.text },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginTop: 4,
  },
  emptyCard: { backgroundColor: colors.surface, borderRadius: 12, padding: 20, alignItems: 'center' },
  emptyText: { color: colors.textMuted, fontSize: 13 },
  sessionCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 13,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sessionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  sessionTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  sessionDate: { color: colors.textDim, fontSize: 12 },
  e1rmBadge: {
    color: colors.purple,
    backgroundColor: 'rgba(168, 85, 247, 0.16)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    fontSize: 11,
    fontWeight: '700',
  },
  exNote: { color: colors.textMuted, fontSize: 12, fontStyle: 'italic', marginBottom: 2 },
  setRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 2 },
  setType: { width: 32, fontSize: 12, fontWeight: '800' },
  setVal: { flex: 1, color: colors.text, fontSize: 13 },
  setE1rm: { color: colors.textDim, fontSize: 12, fontWeight: '600' },
  setNotesBlock: { marginTop: 4, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border, gap: 2 },
  setNoteTxt: { color: colors.textMuted, fontSize: 11 },
});