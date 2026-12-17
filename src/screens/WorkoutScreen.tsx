import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  addExercise,
  deleteRoutine,
  deleteWorkoutSession,
  getExercises,
  getLastSetsForExercise,
  getRoutines,
  getWorkoutDetails,
  getWorkoutHistory,
  saveRoutine,
  saveWorkoutSession,
} from '../db';
import { colors } from '../theme';
import {
  Exercise,
  PrevSet,
  Routine,
  SetType,
  WorkoutSessionSummary,
  WorkoutSetDetail,
} from '../types';
import { formatDuration, formatSetPreview, parseDecimal, parseIntSafe, uid } from '../utils';

interface ActiveSetRow {
  localId: string;
  setType: SetType;
  weight: string;
  reps: string;
  completed: boolean;
  prev?: PrevSet;
}

interface ActiveExerciseBlock {
  localId: string;
  exerciseId: number;
  name: string;
  restSeconds: number;
  sets: ActiveSetRow[];
}

interface ActiveWorkout {
  routineId: number | null;
  name: string;
  startedAtIso: string;
  startedAtMs: number;
  exercises: ActiveExerciseBlock[];
}

interface DraftExercise {
  localId: string;
  exerciseId: number;
  name: string;
  muscleGroup: string;
  defaultSets: string;
  restSeconds: string;
}

const MUSCLE_GROUPS = ['Todos', 'Pecho', 'Espalda', 'Pierna', 'Hombro', 'Brazo', 'Core', 'Otros'];
const SET_TYPE_CYCLE: SetType[] = ['N', 'T', 'W', 'F'];
const SET_TYPE_COLOR: Record<SetType, string> = {
  N: colors.text,
  T: colors.primary,
  W: colors.warning,
  F: colors.danger,
};

const formatDateShort = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function WorkoutScreen({ onActiveChange }: { onActiveChange: (active: boolean) => void }) {
  const [subTab, setSubTab] = useState<'routines' | 'history'>('routines');
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [history, setHistory] = useState<WorkoutSessionSummary[]>([]);
  const [catalog, setCatalog] = useState<Exercise[]>([]);

  const [active, setActive] = useState<ActiveWorkout | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [restEndMs, setRestEndMs] = useState<number | null>(null);
  const [restTotalSec, setRestTotalSec] = useState(120);

  // Editor de rutina
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingRoutineId, setEditingRoutineId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftExercises, setDraftExercises] = useState<DraftExercise[]>([]);

  // Selector de ejercicios
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerMode, setPickerMode] = useState<'routine' | 'active'>('routine');
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerGroup, setPickerGroup] = useState('Todos');
  const [newExName, setNewExName] = useState('');
  const [newExGroup, setNewExGroup] = useState('Pecho');

  // Detalle de historial
  const [detailSession, setDetailSession] = useState<WorkoutSessionSummary | null>(null);
  const [detailSets, setDetailSets] = useState<WorkoutSetDetail[]>([]);

  const refreshData = () => {
    setRoutines(getRoutines());
    setHistory(getWorkoutHistory(40));
    setCatalog(getExercises());
  };

  useEffect(() => {
    refreshData();
  }, []);

  useEffect(() => {
    onActiveChange(active !== null);
  }, [active, onActiveChange]);

  useEffect(() => {
    if (!active && !restEndMs) return;
    const id = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (restEndMs && current >= restEndMs) {
        setRestEndMs(null);
        Vibration.vibrate([0, 250, 120, 250]);
      }
    }, 500);
    return () => clearInterval(id);
  }, [active, restEndMs]);

  const elapsedSec = active ? Math.max(0, Math.floor((nowMs - active.startedAtMs) / 1000)) : 0;
  const restLeftSec = restEndMs ? Math.max(0, Math.ceil((restEndMs - nowMs) / 1000)) : 0;

  const activeStats = useMemo(() => {
    if (!active) return { volume: 0, doneSets: 0, totalSets: 0 };
    let volume = 0;
    let doneSets = 0;
    let totalSets = 0;
    for (const ex of active.exercises) {
      for (const s of ex.sets) {
        totalSets += 1;
        if (s.completed) {
          doneSets += 1;
          if (s.setType !== 'W') {
            volume += parseDecimal(s.weight) * parseIntSafe(s.reps);
          }
        }
      }
    }
    return { volume: Math.round(volume), doneSets, totalSets };
  }, [active]);

  const filteredCatalog = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return catalog.filter((ex) => {
      const groupOk = pickerGroup === 'Todos' || ex.muscle_group === pickerGroup;
      const queryOk = !q || ex.name.toLowerCase().includes(q) || ex.muscle_group.toLowerCase().includes(q);
      return groupOk && queryOk;
    });
  }, [catalog, pickerQuery, pickerGroup]);

  // ---------- Acciones de rutina ----------

  const openNewRoutine = () => {
    setEditingRoutineId(null);
    setDraftName('');
    setDraftNotes('');
    setDraftExercises([]);
    setEditorVisible(true);
  };

  const openEditRoutine = (r: Routine) => {
    setEditingRoutineId(r.id);
    setDraftName(r.name);
    setDraftNotes(r.notes ?? '');
    setDraftExercises(
      r.exercises.map((ex) => ({
        localId: uid(),
        exerciseId: ex.exercise_id,
        name: ex.exercise_name,
        muscleGroup: ex.muscle_group,
        defaultSets: String(ex.default_sets),
        restSeconds: String(ex.rest_seconds),
      }))
    );
    setEditorVisible(true);
  };

  const handleSaveRoutine = () => {
    if (!draftName.trim()) {
      Alert.alert('Falta nombre', 'Ponle un nombre a tu rutina (ej. Push A, Pierna Fuerza).');
      return;
    }
    if (draftExercises.length === 0) {
      Alert.alert('Sin ejercicios', 'Añade al menos un ejercicio a la rutina.');
      return;
    }
    saveRoutine(
      editingRoutineId,
      draftName,
      draftNotes,
      draftExercises.map((d) => ({
        exercise_id: d.exerciseId,
        default_sets: Math.max(1, parseIntSafe(d.defaultSets) || 3),
        rest_seconds: Math.max(15, parseIntSafe(d.restSeconds) || 120),
      }))
    );
    setEditorVisible(false);
    refreshData();
  };

  const confirmDeleteRoutine = (r: Routine) => {
    Alert.alert('Eliminar rutina', `¿Borrar "${r.name}"? Tu historial guardado no se pierde.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: () => {
          deleteRoutine(r.id);
          refreshData();
        },
      },
    ]);
  };

  const handlePickExercise = (ex: Exercise) => {
    if (pickerMode === 'routine') {
      setDraftExercises((prev) => [
        ...prev,
        {
          localId: uid(),
          exerciseId: ex.id,
          name: ex.name,
          muscleGroup: ex.muscle_group,
          defaultSets: '3',
          restSeconds: '120',
        },
      ]);
    } else if (active) {
      const prevSets = getLastSetsForExercise(ex.id);
      const count = Math.max(3, prevSets.length);
      const sets: ActiveSetRow[] = Array.from({ length: count }, (_, idx) => ({
        localId: uid(),
        setType: prevSets[idx]?.set_type ?? 'N',
        weight: '',
        reps: '',
        completed: false,
        prev: prevSets[idx],
      }));
      setActive({
        ...active,
        exercises: [
          ...active.exercises,
          { localId: uid(), exerciseId: ex.id, name: ex.name, restSeconds: 120, sets },
        ],
      });
    }
    setPickerVisible(false);
  };

  const handleCreateCustomExercise = () => {
    if (!newExName.trim()) return;
    const created = addExercise(newExName, newExGroup);
    setCatalog(getExercises());
    setNewExName('');
    handlePickExercise(created);
  };

  // ---------- Acciones de sesión activa ----------

  const startFromRoutine = (r: Routine) => {
    const startedMs = Date.now();
    const blocks: ActiveExerciseBlock[] = r.exercises.map((ex) => {
      const prevSets = getLastSetsForExercise(ex.exercise_id);
      const setCount = Math.max(ex.default_sets, prevSets.length || ex.default_sets);
      return {
        localId: uid(),
        exerciseId: ex.exercise_id,
        name: ex.exercise_name,
        restSeconds: ex.rest_seconds,
        sets: Array.from({ length: setCount }, (_, idx) => ({
          localId: uid(),
          setType: prevSets[idx]?.set_type ?? 'N',
          weight: '',
          reps: '',
          completed: false,
          prev: prevSets[idx],
        })),
      };
    });
    setActive({
      routineId: r.id,
      name: r.name,
      startedAtIso: new Date(startedMs).toISOString(),
      startedAtMs: startedMs,
      exercises: blocks,
    });
    setNowMs(startedMs);
    setRestEndMs(null);
  };

  const startFreeWorkout = () => {
    const startedMs = Date.now();
    setActive({
      routineId: null,
      name: 'Entreno libre',
      startedAtIso: new Date(startedMs).toISOString(),
      startedAtMs: startedMs,
      exercises: [],
    });
    setNowMs(startedMs);
    setRestEndMs(null);
  };

  const updateSetField = (exId: string, setId: string, field: 'weight' | 'reps', value: string) => {
    setActive((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.map((ex) =>
          ex.localId !== exId
            ? ex
            : {
                ...ex,
                sets: ex.sets.map((s) => (s.localId === setId ? { ...s, [field]: value } : s)),
              }
        ),
      };
    });
  };

  const cycleSetType = (exId: string, setId: string) => {
    setActive((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.map((ex) =>
          ex.localId !== exId
            ? ex
            : {
                ...ex,
                sets: ex.sets.map((s) => {
                  if (s.localId !== setId) return s;
                  const next = SET_TYPE_CYCLE[(SET_TYPE_CYCLE.indexOf(s.setType) + 1) % SET_TYPE_CYCLE.length];
                  return { ...s, setType: next };
                }),
              }
        ),
      };
    });
  };

  const toggleSetComplete = (exId: string, setId: string, restSeconds: number) => {
    setActive((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.map((ex) => {
          if (ex.localId !== exId) return ex;
          return {
            ...ex,
            sets: ex.sets.map((s) => {
              if (s.localId !== setId) return s;
              const nextDone = !s.completed;
              const w = s.weight.trim() || (s.prev ? String(s.prev.weight_kg) : '');
              const r = s.reps.trim() || (s.prev ? String(s.prev.reps) : '');
              if (nextDone) {
                const now = Date.now();
                setRestTotalSec(restSeconds);
                setRestEndMs(now + restSeconds * 1000);
                setNowMs(now);
              }
              return { ...s, completed: nextDone, weight: w, reps: r };
            }),
          };
        }),
      };
    });
  };

  const addSetRow = (exId: string) => {
    setActive((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.map((ex) => {
          if (ex.localId !== exId) return ex;
          const last = ex.sets[ex.sets.length - 1];
          return {
            ...ex,
            sets: [
              ...ex.sets,
              {
                localId: uid(),
                setType: 'N',
                weight: last?.weight ?? '',
                reps: '',
                completed: false,
              },
            ],
          };
        }),
      };
    });
  };

  const removeSetRow = (exId: string, setId: string) => {
    setActive((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        exercises: prev.exercises.map((ex) =>
          ex.localId !== exId ? ex : { ...ex, sets: ex.sets.filter((s) => s.localId !== setId) }
        ),
      };
    });
  };

  const removeActiveExercise = (exId: string) => {
    setActive((prev) => {
      if (!prev) return prev;
      return { ...prev, exercises: prev.exercises.filter((ex) => ex.localId !== exId) };
    });
  };

  const adjustRest = (deltaSec: number) => {
    if (!restEndMs) return;
    const next = restEndMs + deltaSec * 1000;
    if (next <= Date.now()) {
      setRestEndMs(null);
    } else {
      setRestEndMs(next);
    }
  };

  const finishActiveWorkout = () => {
    if (!active) return;
    const completedExercises = active.exercises
      .map((ex) => ({
        exerciseId: ex.exerciseId,
        exerciseName: ex.name,
        sets: ex.sets
          .filter((s) => s.completed)
          .map((s) => ({
            setType: s.setType,
            weightKg: parseDecimal(s.weight),
            reps: parseIntSafe(s.reps),
          }))
          .filter((s) => s.reps > 0 || s.weightKg > 0),
      }))
      .filter((ex) => ex.sets.length > 0);

    if (completedExercises.length === 0) {
      Alert.alert(
        'Sin series completadas',
        'Marca al menos una serie con el check ✓ antes de guardar la sesión.'
      );
      return;
    }

    const res = saveWorkoutSession({
      routineId: active.routineId,
      routineName: active.name,
      startedAt: active.startedAtIso,
      durationSec: Math.floor((Date.now() - active.startedAtMs) / 1000),
      exercises: completedExercises,
    });

    setActive(null);
    setRestEndMs(null);
    refreshData();
    setSubTab('history');

    const prText = res.prCount > 0 ? `\nRécords de peso superados: ${res.prCount}` : '';
    Alert.alert(
      'Entreno guardado',
      `Volumen total: ${res.totalVolume} kg${prText}`
    );
  };

  const discardWorkout = () => {
    Alert.alert('Descartar entreno', 'Se perderán las series marcadas en esta sesión.', [
      { text: 'Seguir entrenando', style: 'cancel' },
      {
        text: 'Descartar',
        style: 'destructive',
        onPress: () => {
          setActive(null);
          setRestEndMs(null);
        },
      },
    ]);
  };

  const openHistoryDetail = (session: WorkoutSessionSummary) => {
    setDetailSession(session);
    setDetailSets(getWorkoutDetails(session.id));
  };

  const confirmDeleteSession = (session: WorkoutSessionSummary) => {
    Alert.alert('Borrar sesión', `¿Eliminar "${session.routine_name}" del historial?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: () => {
          deleteWorkoutSession(session.id);
          setDetailSession(null);
          refreshData();
        },
      },
    ]);
  };

  const groupedDetail = useMemo(() => {
    const groups: Array<{ name: string; sets: WorkoutSetDetail[] }> = [];
    for (const s of detailSets) {
      const last = groups[groups.length - 1];
      if (last && last.name === s.exercise_name) {
        last.sets.push(s);
      } else {
        groups.push({ name: s.exercise_name, sets: [s] });
      }
    }
    return groups;
  }, [detailSets]);

  // ---------- VISTA: Entreno en curso ----------

  if (active) {
    return (
      <View style={styles.root}>
        <View style={styles.activeHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.activeTitle} numberOfLines={1}>
              {active.name}
            </Text>
            <Text style={styles.activeMeta}>
              {formatDuration(elapsedSec)} · {activeStats.volume} kg · {activeStats.doneSets}/{activeStats.totalSets} series
            </Text>
          </View>
          <Pressable style={styles.discardBtn} onPress={discardWorkout}>
            <Ionicons name="trash-outline" size={18} color={colors.danger} />
          </Pressable>
          <Pressable style={styles.finishBtn} onPress={finishActiveWorkout}>
            <Text style={styles.finishBtnText}>Finalizar</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {active.exercises.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="barbell-outline" size={32} color={colors.textDim} />
              <Text style={styles.emptyText}>Añade ejercicios para empezar la sesión.</Text>
            </View>
          ) : null}

          {active.exercises.map((ex) => (
            <View key={ex.localId} style={styles.exCard}>
              <View style={styles.exCardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.exTitle}>{ex.name}</Text>
                  <Text style={styles.exRest}>Descanso auto: {ex.restSeconds} s</Text>
                </View>
                <Pressable onPress={() => removeActiveExercise(ex.localId)} hitSlop={8}>
                  <Ionicons name="close" size={20} color={colors.textDim} />
                </Pressable>
              </View>

              <View style={styles.setHeaderRow}>
                <Text style={[styles.colHead, { width: 34 }]}>SER</Text>
                <Text style={[styles.colHead, { flex: 1.1 }]}>ANTERIOR</Text>
                <Text style={[styles.colHead, { width: 64 }]}>KG</Text>
                <Text style={[styles.colHead, { width: 54 }]}>REPS</Text>
                <Text style={[styles.colHead, { width: 38 }]}>OK</Text>
              </View>

              {ex.sets.map((s, idx) => {
                const workingNum = ex.sets.slice(0, idx + 1).filter((r) => r.setType !== 'W').length;
                const label = s.setType === 'N' ? String(workingNum) : s.setType;
                return (
                  <View key={s.localId} style={[styles.setRow, s.completed && styles.setRowDone]}>
                    <Pressable
                      style={styles.typePill}
                      onPress={() => cycleSetType(ex.localId, s.localId)}
                      onLongPress={() => removeSetRow(ex.localId, s.localId)}
                    >
                      <Text style={[styles.typeText, { color: SET_TYPE_COLOR[s.setType] }]}>{label}</Text>
                    </Pressable>

                    <Text style={styles.prevText} numberOfLines={1}>
                      {s.prev ? formatSetPreview(s.prev.weight_kg, s.prev.reps) : '—'}
                    </Text>

                    <TextInput
                      style={styles.numInput}
                      keyboardType="decimal-pad"
                      placeholder={s.prev ? String(s.prev.weight_kg) : '0'}
                      placeholderTextColor={colors.textDim}
                      value={s.weight}
                      onChangeText={(v) => updateSetField(ex.localId, s.localId, 'weight', v)}
                    />

                    <TextInput
                      style={[styles.numInput, { width: 54 }]}
                      keyboardType="number-pad"
                      placeholder={s.prev ? String(s.prev.reps) : '0'}
                      placeholderTextColor={colors.textDim}
                      value={s.reps}
                      onChangeText={(v) => updateSetField(ex.localId, s.localId, 'reps', v)}
                    />

                    <Pressable
                      style={[styles.checkBtn, s.completed && styles.checkBtnDone]}
                      onPress={() => toggleSetComplete(ex.localId, s.localId, ex.restSeconds)}
                    >
                      <Ionicons
                        name="checkmark"
                        size={18}
                        color={s.completed ? '#052e16' : colors.textDim}
                      />
                    </Pressable>
                  </View>
                );
              })}

              <Pressable style={styles.addSetBtn} onPress={() => addSetRow(ex.localId)}>
                <Ionicons name="add" size={16} color={colors.primary} />
                <Text style={styles.addSetText}>Añadir serie</Text>
              </Pressable>
            </View>
          ))}

          <Pressable
            style={styles.secondaryBtn}
            onPress={() => {
              setPickerMode('active');
              setPickerQuery('');
              setPickerVisible(true);
            }}
          >
            <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
            <Text style={styles.secondaryBtnText}>Añadir ejercicio</Text>
          </Pressable>

          <Text style={styles.hintText}>
            Toca el número de serie para cambiar entre Normal, T (Top Set), W (Calentamiento) o F (Fallo). Mantén pulsado para borrar una serie.
          </Text>
        </ScrollView>

        {restEndMs && restLeftSec > 0 ? (
          <View style={styles.restBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.restLabel}>Descanso</Text>
              <Text style={styles.restClock}>{formatDuration(restLeftSec)}</Text>
            </View>
            <Pressable style={styles.restChip} onPress={() => adjustRest(-15)}>
              <Text style={styles.restChipText}>-15s</Text>
            </Pressable>
            <Pressable style={styles.restChip} onPress={() => adjustRest(15)}>
              <Text style={styles.restChipText}>+15s</Text>
            </Pressable>
            <Pressable
              style={[styles.restChip, { backgroundColor: colors.primary }]}
              onPress={() => setRestEndMs(null)}
            >
              <Text style={[styles.restChipText, { color: '#fff' }]}>Saltar</Text>
            </Pressable>
            <View style={styles.restProgressTrack}>
              <View
                style={[
                  styles.restProgressFill,
                  { width: `${Math.min(100, (restLeftSec / restTotalSec) * 100)}%` },
                ]}
              />
            </View>
          </View>
        ) : null}

        {renderPickerModal()}
      </View>
    );
  }

  // ---------- MODAL: Selector de ejercicios ----------

  function renderPickerModal() {
    return (
      <Modal visible={pickerVisible} animationType="slide" onRequestClose={() => setPickerVisible(false)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Elegir ejercicio</Text>
            <Pressable onPress={() => setPickerVisible(false)}>
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </View>

          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color={colors.textDim} />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar ejercicio o grupo..."
              placeholderTextColor={colors.textDim}
              value={pickerQuery}
              onChangeText={setPickerQuery}
            />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 42 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
            {MUSCLE_GROUPS.map((g) => (
              <Pressable
                key={g}
                style={[styles.chip, pickerGroup === g && styles.chipActive]}
                onPress={() => setPickerGroup(g)}
              >
                <Text style={[styles.chipText, pickerGroup === g && styles.chipTextActive]}>{g}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
            <View style={styles.customExCard}>
              <Text style={styles.sectionMini}>Crear ejercicio personalizado</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Ej. Sentadilla búlgara"
                  placeholderTextColor={colors.textDim}
                  value={newExName}
                  onChangeText={setNewExName}
                />
                <Pressable style={styles.primaryMiniBtn} onPress={handleCreateCustomExercise}>
                  <Text style={styles.primaryMiniText}>Crear</Text>
                </Pressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 8 }}>
                {MUSCLE_GROUPS.filter((g) => g !== 'Todos').map((g) => (
                  <Pressable
                    key={g}
                    style={[styles.tinyChip, newExGroup === g && styles.tinyChipActive]}
                    onPress={() => setNewExGroup(g)}
                  >
                    <Text style={[styles.tinyChipText, newExGroup === g && { color: colors.text }]}>{g}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            {filteredCatalog.map((ex) => (
              <Pressable key={ex.id} style={styles.pickerRow} onPress={() => handlePickExercise(ex)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickerName}>{ex.name}</Text>
                  <Text style={styles.pickerGroup}>{ex.muscle_group}</Text>
                </View>
                <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    );
  }

  // ---------- VISTA: Hub de Rutinas e Historial ----------

  return (
    <View style={styles.root}>
      <View style={styles.topHeader}>
        <Text style={styles.screenTitle}>Entreno</Text>
        <Pressable style={styles.primaryPill} onPress={openNewRoutine}>
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.primaryPillText}>Rutina</Text>
        </Pressable>
      </View>

      <View style={styles.segment}>
        <Pressable
          style={[styles.segBtn, subTab === 'routines' && styles.segBtnActive]}
          onPress={() => setSubTab('routines')}
        >
          <Text style={[styles.segText, subTab === 'routines' && styles.segTextActive]}>
            Rutinas ({routines.length})
          </Text>
        </Pressable>
        <Pressable
          style={[styles.segBtn, subTab === 'history' && styles.segBtnActive]}
          onPress={() => setSubTab('history')}
        >
          <Text style={[styles.segText, subTab === 'history' && styles.segTextActive]}>
            Historial ({history.length})
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {subTab === 'routines' ? (
          <>
            <Pressable style={styles.freeCard} onPress={startFreeWorkout}>
              <Ionicons name="flash-outline" size={20} color={colors.primary} />
              <Text style={styles.freeCardText}>Empezar entreno libre</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
            </Pressable>

            {routines.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="barbell-outline" size={34} color={colors.textDim} />
                <Text style={styles.emptyTitle}>Sin rutinas guardadas</Text>
                <Text style={styles.emptyText}>
                  Crea todas las que necesites (Push, Pull, Pierna, Upper...) sin límite.
                </Text>
              </View>
            ) : (
              routines.map((r) => (
                <View key={r.id} style={styles.routineCard}>
                  <View style={styles.routineHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.routineName}>{r.name}</Text>
                      <Text style={styles.routineSub}>
                        {r.exercises.length} ejercicios
                        {r.notes ? ` · ${r.notes}` : ''}
                      </Text>
                    </View>
                    <Pressable onPress={() => openEditRoutine(r)} style={styles.iconBtn}>
                      <Ionicons name="create-outline" size={19} color={colors.textMuted} />
                    </Pressable>
                    <Pressable onPress={() => confirmDeleteRoutine(r)} style={styles.iconBtn}>
                      <Ionicons name="trash-outline" size={19} color={colors.danger} />
                    </Pressable>
                  </View>

                  <Text style={styles.routinePreview} numberOfLines={2}>
                    {r.exercises.map((e) => `${e.exercise_name} (${e.default_sets})`).join(' · ')}
                  </Text>

                  <Pressable style={styles.startBtn} onPress={() => startFromRoutine(r)}>
                    <Ionicons name="play" size={16} color="#fff" />
                    <Text style={styles.startBtnText}>Empezar rutina</Text>
                  </Pressable>
                </View>
              ))
            )}
          </>
        ) : history.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="time-outline" size={34} color={colors.textDim} />
            <Text style={styles.emptyTitle}>Aún sin sesiones</Text>
            <Text style={styles.emptyText}>Cuando termines un entreno aparecerá aquí con su volumen y series.</Text>
          </View>
        ) : (
          history.map((s) => (
            <Pressable key={s.id} style={styles.historyCard} onPress={() => openHistoryDetail(s)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.routineName}>{s.routine_name}</Text>
                <Text style={styles.routineSub}>{formatDateShort(s.finished_at)}</Text>
                <View style={styles.statRow}>
                  <Text style={styles.statBadge}>{formatDuration(s.duration_sec)}</Text>
                  <Text style={styles.statBadge}>{s.total_volume} kg</Text>
                  <Text style={styles.statBadge}>{s.set_count} series</Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
            </Pressable>
          ))
        )}
      </ScrollView>

      {/* Modal: Editor de rutina */}
      <Modal visible={editorVisible} animationType="slide" onRequestClose={() => setEditorVisible(false)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>
              {editingRoutineId ? 'Editar rutina' : 'Nueva rutina'}
            </Text>
            <Pressable onPress={() => setEditorVisible(false)}>
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
            <TextInput
              style={styles.input}
              placeholder="Nombre (ej. Torso A, Pierna Fuerza)"
              placeholderTextColor={colors.textDim}
              value={draftName}
              onChangeText={setDraftName}
            />
            <TextInput
              style={styles.input}
              placeholder="Notas opcionales (ej. Top Set + back-offs)"
              placeholderTextColor={colors.textDim}
              value={draftNotes}
              onChangeText={setDraftNotes}
            />

            {draftExercises.map((d, idx) => (
              <View key={d.localId} style={styles.draftExRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickerName}>
                    {idx + 1}. {d.name}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.miniLabel}>Series</Text>
                      <TextInput
                        style={styles.smallInput}
                        keyboardType="number-pad"
                        value={d.defaultSets}
                        onChangeText={(v) =>
                          setDraftExercises((prev) =>
                            prev.map((item) => (item.localId === d.localId ? { ...item, defaultSets: v } : item))
                          )
                        }
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.miniLabel}>Descanso (s)</Text>
                      <TextInput
                        style={styles.smallInput}
                        keyboardType="number-pad"
                        value={d.restSeconds}
                        onChangeText={(v) =>
                          setDraftExercises((prev) =>
                            prev.map((item) => (item.localId === d.localId ? { ...item, restSeconds: v } : item))
                          )
                        }
                      />
                    </View>
                  </View>
                </View>
                <Pressable
                  onPress={() => setDraftExercises((prev) => prev.filter((item) => item.localId !== d.localId))}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="trash-outline" size={20} color={colors.danger} />
                </Pressable>
              </View>
            ))}

            <Pressable
              style={styles.secondaryBtn}
              onPress={() => {
                setPickerMode('routine');
                setPickerQuery('');
                setPickerVisible(true);
              }}
            >
              <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
              <Text style={styles.secondaryBtnText}>Añadir ejercicio</Text>
            </Pressable>

            <Pressable style={styles.saveFullBtn} onPress={handleSaveRoutine}>
              <Text style={styles.saveFullBtnText}>Guardar rutina</Text>
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      {/* Modal: Detalle de historial */}
      <Modal
        visible={detailSession !== null}
        animationType="slide"
        onRequestClose={() => setDetailSession(null)}
      >
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle}>{detailSession?.routine_name}</Text>
              {detailSession ? (
                <Text style={styles.routineSub}>
                  {formatDateShort(detailSession.finished_at)} · {formatDuration(detailSession.duration_sec)} · {detailSession.total_volume} kg
                </Text>
              ) : null}
            </View>
            <Pressable onPress={() => setDetailSession(null)}>
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
            {groupedDetail.map((g) => (
              <View key={g.name} style={styles.exCard}>
                <Text style={styles.exTitle}>{g.name}</Text>
                {g.sets.map((s, idx) => (
                  <View key={s.id} style={styles.detailSetRow}>
                    <Text style={[styles.detailType, { color: SET_TYPE_COLOR[s.set_type] }]}>
                      {s.set_type === 'N' ? `#${idx + 1}` : s.set_type}
                    </Text>
                    <Text style={styles.detailValue}>
                      {s.weight_kg} kg × {s.reps} reps
                    </Text>
                  </View>
                ))}
              </View>
            ))}

            {detailSession ? (
              <Pressable
                style={[styles.secondaryBtn, { borderColor: colors.danger }]}
                onPress={() => confirmDeleteSession(detailSession)}
              >
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
                <Text style={[styles.secondaryBtnText, { color: colors.danger }]}>Eliminar sesión</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </View>
      </Modal>

      {renderPickerModal()}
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
  primaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  primaryPillText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 12,
    padding: 4,
  },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  segBtnActive: { backgroundColor: colors.surfaceAlt },
  segText: { color: colors.textMuted, fontWeight: '600', fontSize: 13 },
  segTextActive: { color: colors.text },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 100, gap: 12 },
  freeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
  },
  freeCardText: { color: colors.text, fontWeight: '600', fontSize: 15, flex: 1 },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 28,
    marginTop: 8,
  },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  emptyText: { color: colors.textMuted, textAlign: 'center', fontSize: 13, lineHeight: 19 },
  routineCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 15,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  routineHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  routineName: { color: colors.text, fontSize: 17, fontWeight: '700' },
  routineSub: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  routinePreview: { color: colors.textDim, fontSize: 13, lineHeight: 18 },
  iconBtn: { padding: 6 },
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 10,
  },
  startBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  historyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  statBadge: {
    color: colors.primary,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    fontSize: 12,
    fontWeight: '600',
  },
  activeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  activeTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  activeMeta: { color: colors.primary, fontSize: 12, fontWeight: '600', marginTop: 2 },
  discardBtn: { padding: 8, borderRadius: 10, backgroundColor: colors.dangerSoft },
  finishBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.success },
  finishBtnText: { color: '#052e16', fontWeight: '800', fontSize: 14 },
  exCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  exCardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  exTitle: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  exRest: { color: colors.textDim, fontSize: 11, marginTop: 1 },
  setHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  colHead: { color: colors.textDim, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 2,
    borderRadius: 8,
  },
  setRowDone: { backgroundColor: colors.successSoft },
  typePill: {
    width: 34,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeText: { fontWeight: '800', fontSize: 13 },
  prevText: { flex: 1.1, color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  numInput: {
    width: 64,
    height: 36,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: 8,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '600',
  },
  checkBtn: {
    width: 38,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBtnDone: { backgroundColor: colors.success },
  addSetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 8,
    marginTop: 2,
  },
  addSetText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 12,
  },
  secondaryBtnText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  hintText: { color: colors.textDim, fontSize: 11, textAlign: 'center', lineHeight: 16 },
  restBar: {
    position: 'absolute',
    bottom: 12,
    left: 16,
    right: 16,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.primary,
    overflow: 'hidden',
  },
  restLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  restClock: { color: colors.text, fontSize: 20, fontWeight: '800' },
  restChip: {
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  restChipText: { color: colors.text, fontSize: 12, fontWeight: '700' },
  restProgressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: colors.border,
  },
  restProgressFill: { height: 3, backgroundColor: colors.primary },
  modalRoot: { flex: 1, backgroundColor: colors.bg, paddingTop: 18 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  modalTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, color: colors.text, paddingVertical: 10, fontSize: 14 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
    alignSelf: 'center',
  },
  chipActive: { backgroundColor: colors.primary },
  chipText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  customExCard: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 4,
  },
  sectionMini: { color: colors.textMuted, fontSize: 12, fontWeight: '600', marginBottom: 8 },
  primaryMiniBtn: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  primaryMiniText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  tinyChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: colors.surfaceAlt,
  },
  tinyChipActive: { backgroundColor: colors.primary },
  tinyChipText: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 13,
  },
  pickerName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  pickerGroup: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  draftExRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  miniLabel: { color: colors.textDim, fontSize: 11, marginBottom: 3 },
  smallInput: {
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 14,
    fontWeight: '600',
  },
  saveFullBtn: {
    backgroundColor: colors.success,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  saveFullBtnText: { color: '#052e16', fontWeight: '800', fontSize: 15 },
  detailSetRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, gap: 12 },
  detailType: { width: 32, fontWeight: '700', fontSize: 13 },
  detailValue: { color: colors.text, fontSize: 14 },
});