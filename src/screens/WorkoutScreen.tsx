import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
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
  getWorkoutExerciseNotes,
  getWorkoutHistory,
  getWorkoutPrefs,
  saveRoutine,
  saveWorkoutSession,
  updateWorkoutSession,
} from '../db';
import {
  cancelRestNotification,
  playRestAlert,
  scheduleRestNotification,
} from '../services/restAlert';
import { colors } from '../theme';
import {
  Exercise,
  PrevSet,
  Routine,
  SetType,
  SupersetGroup,
  WorkoutPrefs,
  WorkoutSessionSummary,
  WorkoutSetDetail,
} from '../types';
import {
  calcE1RM,
  formatDuration,
  formatSetPreview,
  formatWeight,
  parseDecimal,
  parseFirstInt,
  parseIntSafe,
  parseOptionalDecimal,
  uid,
} from '../utils';
import { ExerciseDetailModal } from './workout/ExerciseDetailModal';
import { WorkoutSettingsModal } from './workout/WorkoutSettingsModal';

interface DraftSetRow {
  localId: string;
  setType: SetType;
  targetWeight: string;
  targetReps: string;
  targetEffort: string;
  restSeconds: string;
  notes: string;
  showNote: boolean;
}

interface DraftExercise {
  localId: string;
  exerciseId: number;
  name: string;
  muscleGroup: string;
  notes: string;
  supersetGroup: SupersetGroup | null;
  sets: DraftSetRow[];
}

interface ActiveSetRow {
  localId: string;
  setType: SetType;
  weight: string;
  reps: string;
  effort: string;
  targetWeight: number | null;
  targetReps: string | null;
  targetEffort: number | null;
  restSeconds: number;
  notes: string;
  showNote: boolean;
  completed: boolean;
  prev?: PrevSet;
}

interface ActiveExerciseBlock {
  localId: string;
  exerciseId: number;
  name: string;
  notes: string;
  showExNote: boolean;
  supersetGroup: SupersetGroup | null;
  sets: ActiveSetRow[];
}

interface ActiveWorkout {
  routineId: number | null;
  name: string;
  sessionNotes: string;
  startedAtIso: string;
  startedAtMs: number;
  exercises: ActiveExerciseBlock[];
}

const MUSCLE_GROUPS = ['Todos', 'Pecho', 'Espalda', 'Pierna', 'Hombro', 'Brazo', 'Core', 'Otros'];
const SET_TYPE_CYCLE: SetType[] = ['N', 'T', 'W', 'F'];
const SET_TYPE_COLOR: Record<SetType, string> = {
  N: colors.text,
  T: colors.primary,
  W: colors.warning,
  F: colors.danger,
};
const SUPERSET_CYCLE: Array<SupersetGroup | null> = [null, 'A', 'B', 'C', 'D'];
const SUPERSET_COLOR: Record<SupersetGroup, string> = {
  A: '#06b6d4',
  B: '#a855f7',
  C: '#f97316',
  D: '#ec4899',
};

const formatDateShort = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const nextSuperset = (cur: SupersetGroup | null): SupersetGroup | null =>
  SUPERSET_CYCLE[(SUPERSET_CYCLE.indexOf(cur) + 1) % SUPERSET_CYCLE.length];

const nextSetType = (cur: SetType): SetType =>
  SET_TYPE_CYCLE[(SET_TYPE_CYCLE.indexOf(cur) + 1) % SET_TYPE_CYCLE.length];

function buildTopSetPreset(): DraftSetRow[] {
  return [
    { localId: uid(), setType: 'W', targetWeight: '', targetReps: '8', targetEffort: '', restSeconds: '60', notes: 'Calentamiento', showNote: false },
    { localId: uid(), setType: 'W', targetWeight: '', targetReps: '3', targetEffort: '', restSeconds: '90', notes: 'Aproximación', showNote: false },
    { localId: uid(), setType: 'T', targetWeight: '', targetReps: '5-6', targetEffort: '1', restSeconds: '240', notes: 'Top Set', showNote: true },
    { localId: uid(), setType: 'N', targetWeight: '', targetReps: '8-10', targetEffort: '2', restSeconds: '150', notes: 'Back-off', showNote: false },
    { localId: uid(), setType: 'N', targetWeight: '', targetReps: '8-10', targetEffort: '1', restSeconds: '150', notes: 'Back-off', showNote: false },
  ];
}

export function WorkoutScreen({ onActiveChange }: { onActiveChange: (active: boolean) => void }) {
  const [subTab, setSubTab] = useState<'routines' | 'exercises' | 'history'>('routines');
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [history, setHistory] = useState<WorkoutSessionSummary[]>([]);
  const [catalog, setCatalog] = useState<Exercise[]>([]);
  const [prefs, setPrefs] = useState<WorkoutPrefs>(() => getWorkoutPrefs());

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);

  // Filtro catálogo tab
  const [catQuery, setCatQuery] = useState('');
  const [catGroup, setCatGroup] = useState('Todos');
  const [catNewName, setCatNewName] = useState('');
  const [catNewGroup, setCatNewGroup] = useState('Pecho');

  // Sesión activa
  const [active, setActive] = useState<ActiveWorkout | null>(null);
  const [activePickerVisible, setActivePickerVisible] = useState(false);
  const [showSessionNote, setShowSessionNote] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [restEndMs, setRestEndMs] = useState<number | null>(null);
  const [restTotalSec, setRestTotalSec] = useState(120);
  const [restNextLabel, setRestNextLabel] = useState('');
  const [ssHint, setSsHint] = useState<string | null>(null);

  // Editor de rutina (sin modales anidados)
  const [editorVisible, setEditorVisible] = useState(false);
  const [editorShowPicker, setEditorShowPicker] = useState(false);
  const [editingRoutineId, setEditingRoutineId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftExercises, setDraftExercises] = useState<DraftExercise[]>([]);

  // Picker compartido
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerGroup, setPickerGroup] = useState('Todos');
  const [newExName, setNewExName] = useState('');
  const [newExGroup, setNewExGroup] = useState('Pecho');

  // Detalle / Edición de historial
  const [detailSession, setDetailSession] = useState<WorkoutSessionSummary | null>(null);
  const [detailSets, setDetailSets] = useState<WorkoutSetDetail[]>([]);
  const [detailNotesMap, setDetailNotesMap] = useState<Record<number, string>>({});
  const [detailMode, setDetailMode] = useState<'view' | 'edit' | 'picker'>('view');
  const [editSessionName, setEditSessionName] = useState('');
  const [editSessionNotes, setEditSessionNotes] = useState('');
  const [editBlocks, setEditBlocks] = useState<ActiveExerciseBlock[]>([]);

  // Refs para evitar closures obsoletos en timer/AppState
  const restEndRef = useRef<number | null>(null);
  const prefsRef = useRef<WorkoutPrefs>(prefs);
  const appStateRef = useRef(AppState.currentState);

  restEndRef.current = restEndMs;
  prefsRef.current = prefs;

  const refreshData = () => {
    setRoutines(getRoutines());
    setHistory(getWorkoutHistory(60));
    setCatalog(getExercises());
  };

  useEffect(() => {
    refreshData();
  }, []);

  useEffect(() => {
    onActiveChange(active !== null);
  }, [active, onActiveChange]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      appStateRef.current = next;
      if (next === 'active') {
        const now = Date.now();
        setNowMs(now);
        // Si terminó mientras estaba en segundo plano, ya sonó la notificación del sistema
        if (restEndRef.current && now >= restEndRef.current) {
          setRestEndMs(null);
        }
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!active && !restEndMs) return;
    const id = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (restEndRef.current && current >= restEndRef.current) {
        const inForeground = appStateRef.current === 'active';
        setRestEndMs(null);
        if (inForeground) {
          cancelRestNotification();
          playRestAlert(prefsRef.current.restSound, prefsRef.current.restVibration);
        }
      }
    }, 400);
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
          if (s.setType !== 'W') volume += parseDecimal(s.weight) * parseIntSafe(s.reps);
        }
      }
    }
    return { volume: Math.round(volume), doneSets, totalSets };
  }, [active]);

  const filteredPickerCatalog = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return catalog.filter((ex) => {
      const gOk = pickerGroup === 'Todos' || ex.muscle_group === pickerGroup;
      const qOk = !q || ex.name.toLowerCase().includes(q) || ex.muscle_group.toLowerCase().includes(q);
      return gOk && qOk;
    });
  }, [catalog, pickerQuery, pickerGroup]);

  const filteredTabCatalog = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    return catalog.filter((ex) => {
      const gOk = catGroup === 'Todos' || ex.muscle_group === catGroup;
      const qOk = !q || ex.name.toLowerCase().includes(q) || ex.muscle_group.toLowerCase().includes(q);
      return gOk && qOk;
    });
  }, [catalog, catQuery, catGroup]);

  // ---------- Helpers de descanso ----------

  const startRest = (seconds: number, nextLabel: string) => {
    if (seconds <= 0) {
      Vibration.vibrate(100);
      setRestEndMs(null);
      setSsHint(nextLabel || 'Siguiente ejercicio de la superserie');
      setTimeout(() => setSsHint(null), 4000);
      return;
    }
    const now = Date.now();
    setRestTotalSec(seconds);
    setRestNextLabel(nextLabel);
    setRestEndMs(now + seconds * 1000);
    setNowMs(now);
    setSsHint(null);
    if (prefs.restNotifications) {
      scheduleRestNotification(
        seconds,
        prefs.restSound,
        prefs.restVibration,
        nextLabel || 'Hora de tu siguiente serie.'
      );
    }
  };

  const adjustRest = (deltaSec: number) => {
    if (!restEndMs) return;
    const nextEnd = restEndMs + deltaSec * 1000;
    const remainSec = Math.ceil((nextEnd - Date.now()) / 1000);
    if (remainSec <= 0) {
      setRestEndMs(null);
      cancelRestNotification();
    } else {
      setRestEndMs(nextEnd);
      if (prefs.restNotifications) {
        scheduleRestNotification(
          remainSec,
          prefs.restSound,
          prefs.restVibration,
          restNextLabel || 'Hora de tu siguiente serie.'
        );
      }
    }
  };

  const skipRest = () => {
    setRestEndMs(null);
    cancelRestNotification();
  };

  // ---------- Acciones del editor de rutinas ----------

  const openNewRoutine = () => {
    setEditingRoutineId(null);
    setDraftName('');
    setDraftNotes('');
    setDraftExercises([]);
    setEditorShowPicker(false);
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
        notes: ex.notes ?? '',
        supersetGroup: ex.superset_group,
        sets:
          ex.sets.length > 0
            ? ex.sets.map((s) => ({
                localId: uid(),
                setType: s.set_type,
                targetWeight: s.target_weight !== null ? String(s.target_weight) : '',
                targetReps: s.target_reps ?? '',
                targetEffort: s.target_effort !== null ? String(s.target_effort) : '',
                restSeconds: String(s.rest_seconds),
                notes: s.notes ?? '',
                showNote: Boolean(s.notes),
              }))
            : [
                {
                  localId: uid(),
                  setType: 'N',
                  targetWeight: '',
                  targetReps: '8-10',
                  targetEffort: '',
                  restSeconds: String(ex.rest_seconds ?? 120),
                  notes: '',
                  showNote: false,
                },
              ],
      }))
    );
    setEditorShowPicker(false);
    setEditorVisible(true);
  };

  const moveDraftExercise = (idx: number, dir: -1 | 1) => {
    setDraftExercises((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const updateDraftSet = (
    exLocalId: string,
    setLocalId: string,
    patch: Partial<DraftSetRow>
  ) => {
    setDraftExercises((prev) =>
      prev.map((ex) =>
        ex.localId !== exLocalId
          ? ex
          : { ...ex, sets: ex.sets.map((s) => (s.localId === setLocalId ? { ...s, ...patch } : s)) }
      )
    );
  };

  const addDraftSet = (exLocalId: string) => {
    setDraftExercises((prev) =>
      prev.map((ex) => {
        if (ex.localId !== exLocalId) return ex;
        const last = ex.sets[ex.sets.length - 1];
        return {
          ...ex,
          sets: [
            ...ex.sets,
            {
              localId: uid(),
              setType: last?.setType === 'W' ? 'N' : last?.setType ?? 'N',
              targetWeight: last?.targetWeight ?? '',
              targetReps: last?.targetReps ?? '8-10',
              targetEffort: last?.targetEffort ?? '',
              restSeconds: last?.restSeconds ?? '120',
              notes: '',
              showNote: false,
            },
          ],
        };
      })
    );
  };

  const handleSaveRoutine = () => {
    if (!draftName.trim()) {
      Alert.alert('Falta nombre', 'Ponle un nombre a tu rutina.');
      return;
    }
    if (draftExercises.length === 0) {
      Alert.alert('Sin ejercicios', 'Añade al menos un ejercicio.');
      return;
    }
    saveRoutine(
      editingRoutineId,
      draftName,
      draftNotes,
      draftExercises.map((d) => ({
        exercise_id: d.exerciseId,
        notes: d.notes || null,
        superset_group: d.supersetGroup,
        sets: d.sets.map((s) => ({
          set_type: s.setType,
          target_weight: parseOptionalDecimal(s.targetWeight),
          target_reps: s.targetReps.trim() || null,
          target_effort: parseOptionalDecimal(s.targetEffort),
          rest_seconds: Math.max(0, parseIntSafe(s.restSeconds)),
          notes: s.notes.trim() || null,
        })),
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

  // ---------- Selección de ejercicio (rutina / sesión / edición historial) ----------

  const buildNewActiveBlock = (ex: Exercise): ActiveExerciseBlock => {
    const prevSets = getLastSetsForExercise(ex.id);
    const count = Math.max(3, prevSets.length);
    return {
      localId: uid(),
      exerciseId: ex.id,
      name: ex.name,
      notes: '',
      showExNote: false,
      supersetGroup: null,
      sets: Array.from({ length: count }, (_, idx) => ({
        localId: uid(),
        setType: prevSets[idx]?.set_type ?? 'N',
        weight: '',
        reps: '',
        effort: '',
        targetWeight: null,
        targetReps: null,
        targetEffort: null,
        restSeconds: 120,
        notes: '',
        showNote: false,
        completed: false,
        prev: prevSets[idx],
      })),
    };
  };

  const handlePickExercise = (ex: Exercise, target: 'routine' | 'active' | 'historyEdit') => {
    if (target === 'routine') {
      setDraftExercises((prev) => [
        ...prev,
        {
          localId: uid(),
          exerciseId: ex.id,
          name: ex.name,
          muscleGroup: ex.muscle_group,
          notes: '',
          supersetGroup: null,
          sets: [
            { localId: uid(), setType: 'N', targetWeight: '', targetReps: '8-10', targetEffort: '', restSeconds: '120', notes: '', showNote: false },
            { localId: uid(), setType: 'N', targetWeight: '', targetReps: '8-10', targetEffort: '', restSeconds: '120', notes: '', showNote: false },
            { localId: uid(), setType: 'N', targetWeight: '', targetReps: '8-10', targetEffort: '', restSeconds: '120', notes: '', showNote: false },
          ],
        },
      ]);
      setEditorShowPicker(false);
    } else if (target === 'active' && active) {
      setActive({ ...active, exercises: [...active.exercises, buildNewActiveBlock(ex)] });
      setActivePickerVisible(false);
    } else if (target === 'historyEdit') {
      setEditBlocks((prev) => [...prev, buildNewActiveBlock(ex)]);
      setDetailMode('edit');
    }
  };

  const createExerciseFromPicker = (target: 'routine' | 'active' | 'historyEdit') => {
    if (!newExName.trim()) return;
    const created = addExercise(newExName, newExGroup);
    setCatalog(getExercises());
    setNewExName('');
    handlePickExercise(created, target);
  };

  const handleCreateExerciseInTab = () => {
    if (!catNewName.trim()) return;
    addExercise(catNewName, catNewGroup);
    setCatNewName('');
    refreshData();
  };

  // ---------- Sesión activa ----------

  const startFromRoutine = (r: Routine) => {
    const startedMs = Date.now();
    const blocks: ActiveExerciseBlock[] = r.exercises.map((ex) => {
      const prevSets = getLastSetsForExercise(ex.exercise_id);
      const planned = ex.sets.length > 0 ? ex.sets : [];
      const sets: ActiveSetRow[] =
        planned.length > 0
          ? planned.map((ps, idx) => ({
              localId: uid(),
              setType: ps.set_type,
              weight: '',
              reps: '',
              effort: '',
              targetWeight: ps.target_weight,
              targetReps: ps.target_reps,
              targetEffort: ps.target_effort,
              restSeconds: ps.rest_seconds,
              notes: ps.notes ?? '',
              showNote: Boolean(ps.notes),
              completed: false,
              prev: prevSets[idx],
            }))
          : Array.from({ length: Math.max(1, ex.default_sets) }, (_, idx) => ({
              localId: uid(),
              setType: prevSets[idx]?.set_type ?? 'N',
              weight: '',
              reps: '',
              effort: '',
              targetWeight: null,
              targetReps: null,
              targetEffort: null,
              restSeconds: ex.rest_seconds ?? 120,
              notes: '',
              showNote: false,
              completed: false,
              prev: prevSets[idx],
            }));
      return {
        localId: uid(),
        exerciseId: ex.exercise_id,
        name: ex.exercise_name,
        notes: ex.notes ?? '',
        showExNote: Boolean(ex.notes),
        supersetGroup: ex.superset_group,
        sets,
      };
    });

    setActive({
      routineId: r.id,
      name: r.name,
      sessionNotes: '',
      startedAtIso: new Date(startedMs).toISOString(),
      startedAtMs: startedMs,
      exercises: blocks,
    });
    setShowSessionNote(false);
    setNowMs(startedMs);
    skipRest();
  };

  const startFreeWorkout = () => {
    const startedMs = Date.now();
    setActive({
      routineId: null,
      name: 'Entreno libre',
      sessionNotes: '',
      startedAtIso: new Date(startedMs).toISOString(),
      startedAtMs: startedMs,
      exercises: [],
    });
    setShowSessionNote(false);
    setNowMs(startedMs);
    skipRest();
  };

  const toggleActiveSetComplete = (exId: string, setId: string) => {
    if (!active) return;
    let triggerAlert: { sec: number; hint: string } | null = null;

    const updatedExercises = active.exercises.map((ex) => {
      if (ex.localId !== exId) return ex;
      const newSets = ex.sets.map((s, idx) => {
        if (s.localId !== setId) return s;
        const nextDone = !s.completed;
        const w =
          s.weight.trim() ||
          (s.targetWeight !== null ? String(s.targetWeight) : '') ||
          (s.prev ? String(s.prev.weight_kg) : '');
        const r =
          s.reps.trim() ||
          (s.prev ? String(s.prev.reps) : '') ||
          parseFirstInt(s.targetReps);
        const eff =
          s.effort.trim() || (s.targetEffort !== null ? String(s.targetEffort) : '');

        if (nextDone) {
          const nextInEx = ex.sets[idx + 1];
          const hint = ex.supersetGroup
            ? nextInEx
              ? `SS ${ex.supersetGroup} · Siguiente: ${ex.name}`
              : `Superserie ${ex.supersetGroup} completada`
            : nextInEx
            ? `Siguiente: ${ex.name}${nextInEx.targetReps ? ` (${nextInEx.targetReps} reps)` : ''}`
            : `Siguiente ejercicio tras ${ex.name}`;
          triggerAlert = { sec: s.restSeconds, hint };
        }
        return { ...s, completed: nextDone, weight: w, reps: r, effort: eff };
      });
      return { ...ex, sets: newSets };
    });

    setActive({ ...active, exercises: updatedExercises });
    if (triggerAlert) {
      const { sec, hint } = triggerAlert as { sec: number; hint: string };
      startRest(sec, hint);
    }
  };

  const finishActiveWorkout = () => {
    if (!active) return;
    const completedExercises = active.exercises
      .map((ex) => ({
        exerciseId: ex.exerciseId,
        exerciseName: ex.name,
        exerciseNotes: ex.notes.trim() || null,
        supersetGroup: ex.supersetGroup,
        sets: ex.sets
          .filter((s) => s.completed)
          .map((s) => ({
            setType: s.setType,
            weightKg: parseDecimal(s.weight),
            reps: parseIntSafe(s.reps),
            effort: parseOptionalDecimal(s.effort),
            effortType: prefs.effortMode,
            notes: s.notes.trim() || null,
            targetReps: s.targetReps,
            restSeconds: s.restSeconds,
          }))
          .filter((s) => s.reps > 0 || s.weightKg > 0),
      }))
      .filter((ex) => ex.sets.length > 0);

    if (completedExercises.length === 0) {
      Alert.alert('Sin series completadas', 'Marca al menos una serie con el check ✓ antes de guardar.');
      return;
    }

    const res = saveWorkoutSession({
      routineId: active.routineId,
      routineName: active.name,
      sessionNotes: active.sessionNotes.trim() || null,
      startedAt: active.startedAtIso,
      durationSec: Math.floor((Date.now() - active.startedAtMs) / 1000),
      exercises: completedExercises,
    });

    setActive(null);
    skipRest();
    refreshData();
    setSubTab('history');

    const lines = [`Volumen total: ${res.totalVolume} kg`];
    if (res.e1rmPRs.length > 0) lines.push(`PR e1RM: ${res.e1rmPRs.join(', ')}`);
    if (res.weightPRs.length > 0) lines.push(`PR Peso máx: ${res.weightPRs.join(', ')}`);
    if (res.volumePRs.length > 0) lines.push(`PR Volumen serie: ${res.volumePRs.join(', ')}`);
    Alert.alert('Entreno guardado', lines.join('\n'));
  };

  const discardWorkout = () => {
    Alert.alert('Descartar entreno', 'Se perderán las series marcadas en esta sesión.', [
      { text: 'Seguir entrenando', style: 'cancel' },
      {
        text: 'Descartar',
        style: 'destructive',
        onPress: () => {
          setActive(null);
          skipRest();
        },
      },
    ]);
  };

  // ---------- Historial y edición de sesiones pasadas ----------

  const openHistoryDetail = (session: WorkoutSessionSummary) => {
    const sets = getWorkoutDetails(session.id);
    const notesMap = getWorkoutExerciseNotes(session.id);
    setDetailSession(session);
    setDetailSets(sets);
    setDetailNotesMap(notesMap);
    setDetailMode('view');
  };

  const groupedDetail = useMemo(() => {
    const groups: Array<{
      exerciseId: number;
      name: string;
      supersetGroup: SupersetGroup | null;
      notes: string;
      sets: WorkoutSetDetail[];
    }> = [];
    for (const s of detailSets) {
      const last = groups[groups.length - 1];
      if (last && last.exerciseId === s.exercise_id) {
        last.sets.push(s);
      } else {
        groups.push({
          exerciseId: s.exercise_id,
          name: s.exercise_name,
          supersetGroup: s.superset_group,
          notes: detailNotesMap[s.exercise_id] ?? '',
          sets: [s],
        });
      }
    }
    return groups;
  }, [detailSets, detailNotesMap]);

  const enterHistoryEdit = () => {
    if (!detailSession) return;
    setEditSessionName(detailSession.routine_name);
    setEditSessionNotes(detailSession.notes ?? '');
    setEditBlocks(
      groupedDetail.map((g) => ({
        localId: uid(),
        exerciseId: g.exerciseId,
        name: g.name,
        notes: g.notes,
        showExNote: Boolean(g.notes),
        supersetGroup: g.supersetGroup,
        sets: g.sets.map((s) => ({
          localId: uid(),
          setType: s.set_type,
          weight: String(s.weight_kg),
          reps: String(s.reps),
          effort: s.effort !== null ? String(s.effort) : '',
          targetWeight: null,
          targetReps: s.target_reps,
          targetEffort: null,
          restSeconds: s.rest_seconds ?? 120,
          notes: s.notes ?? '',
          showNote: Boolean(s.notes),
          completed: true,
        })),
      }))
    );
    setDetailMode('edit');
  };

  const saveHistoryEdit = () => {
    if (!detailSession) return;
    const payload = editBlocks
      .map((ex) => ({
        exerciseId: ex.exerciseId,
        exerciseName: ex.name,
        exerciseNotes: ex.notes.trim() || null,
        supersetGroup: ex.supersetGroup,
        sets: ex.sets
          .map((s) => ({
            setType: s.setType,
            weightKg: parseDecimal(s.weight),
            reps: parseIntSafe(s.reps),
            effort: parseOptionalDecimal(s.effort),
            effortType: prefs.effortMode,
            notes: s.notes.trim() || null,
            targetReps: s.targetReps,
            restSeconds: s.restSeconds,
          }))
          .filter((s) => s.reps > 0 || s.weightKg > 0),
      }))
      .filter((ex) => ex.sets.length > 0);

    if (payload.length === 0) {
      Alert.alert('Sin series', 'Deja al menos una serie válida o borra la sesión.');
      return;
    }

    const newVol = updateWorkoutSession(
      detailSession.id,
      editSessionName,
      editSessionNotes.trim() || null,
      payload
    );
    const updatedSummary: WorkoutSessionSummary = {
      ...detailSession,
      routine_name: editSessionName.trim() || 'Entreno libre',
      notes: editSessionNotes.trim() || null,
      total_volume: newVol,
      set_count: payload.reduce((acc, e) => acc + e.sets.length, 0),
    };
    setDetailSession(updatedSummary);
    setDetailSets(getWorkoutDetails(detailSession.id));
    setDetailNotesMap(getWorkoutExerciseNotes(detailSession.id));
    setDetailMode('view');
    refreshData();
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

  // ---------- Picker reutilizable inline ----------

  const renderInlinePicker = (
    target: 'routine' | 'active' | 'historyEdit',
    onClosePicker: () => void
  ) => (
    <View style={styles.modalRoot}>
      <View style={styles.modalHeader}>
        <Text style={styles.modalTitle}>Elegir ejercicio</Text>
        <Pressable onPress={onClosePicker}>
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

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ maxHeight: 42 }}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
      >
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
          <Text style={styles.sectionMini}>Crear ejercicio nuevo</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Ej. Sentadilla búlgara"
              placeholderTextColor={colors.textDim}
              value={newExName}
              onChangeText={setNewExName}
            />
            <Pressable style={styles.primaryMiniBtn} onPress={() => createExerciseFromPicker(target)}>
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

        {filteredPickerCatalog.map((ex) => (
          <Pressable key={ex.id} style={styles.pickerRow} onPress={() => handlePickExercise(ex, target)}>
            <View style={{ flex: 1 }}>
              <Text style={styles.pickerName}>{ex.name}</Text>
              <Text style={styles.pickerGroup}>{ex.muscle_group}</Text>
            </View>
            <Ionicons name="add-circle-outline" size={22} color={colors.primary} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );

  // ---------- VISTA 1: Sesión activa en vivo ----------

  if (active) {
    return (
      <View style={styles.root}>
        <View style={styles.activeHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.activeTitle} numberOfLines={1}>{active.name}</Text>
            <Text style={styles.activeMeta}>
              {formatDuration(elapsedSec)} · {activeStats.volume} kg · {activeStats.doneSets}/{activeStats.totalSets}
            </Text>
          </View>
          <Pressable style={styles.iconBtn} onPress={() => setShowSessionNote((v) => !v)}>
            <Ionicons
              name="document-text-outline"
              size={20}
              color={active.sessionNotes ? colors.primary : colors.textMuted}
            />
          </Pressable>
          <Pressable style={styles.iconBtn} onPress={() => setSettingsVisible(true)}>
            <Ionicons name="settings-outline" size={20} color={colors.textMuted} />
          </Pressable>
          <Pressable style={styles.discardBtn} onPress={discardWorkout}>
            <Ionicons name="trash-outline" size={18} color={colors.danger} />
          </Pressable>
          <Pressable style={styles.finishBtn} onPress={finishActiveWorkout}>
            <Text style={styles.finishBtnText}>Guardar</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {showSessionNote ? (
            <TextInput
              style={styles.input}
              placeholder="Nota general del entreno (ej. poco sueño, buen pump...)"
              placeholderTextColor={colors.textDim}
              value={active.sessionNotes}
              onChangeText={(v) => setActive({ ...active, sessionNotes: v })}
            />
          ) : null}

          {active.exercises.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="barbell-outline" size={32} color={colors.textDim} />
              <Text style={styles.emptyText}>Añade ejercicios para empezar.</Text>
            </View>
          ) : null}

          {active.exercises.map((ex) => {
            const ssColor = ex.supersetGroup ? SUPERSET_COLOR[ex.supersetGroup] : undefined;
            return (
              <View
                key={ex.localId}
                style={[
                  styles.exCard,
                  ssColor ? { borderLeftWidth: 4, borderLeftColor: ssColor } : undefined,
                ]}
              >
                <View style={styles.exCardHeader}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.exTitle} numberOfLines={1}>{ex.name}</Text>
                      {ex.supersetGroup ? (
                        <Text style={[styles.ssBadge, { backgroundColor: ssColor }]}>
                          SS {ex.supersetGroup}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <Pressable
                    style={styles.miniToolBtn}
                    onPress={() =>
                      setActive({
                        ...active,
                        exercises: active.exercises.map((item) =>
                          item.localId === ex.localId
                            ? { ...item, supersetGroup: nextSuperset(item.supersetGroup) }
                            : item
                        ),
                      })
                    }
                  >
                    <Ionicons name="link-outline" size={16} color={ssColor ?? colors.textDim} />
                  </Pressable>
                  <Pressable
                    style={styles.miniToolBtn}
                    onPress={() =>
                      setActive({
                        ...active,
                        exercises: active.exercises.map((item) =>
                          item.localId === ex.localId ? { ...item, showExNote: !item.showExNote } : item
                        ),
                      })
                    }
                  >
                    <Ionicons
                      name="document-text-outline"
                      size={16}
                      color={ex.notes ? colors.primary : colors.textDim}
                    />
                  </Pressable>
                  <Pressable
                    style={styles.miniToolBtn}
                    onPress={() =>
                      setActive({
                        ...active,
                        exercises: active.exercises.filter((item) => item.localId !== ex.localId),
                      })
                    }
                  >
                    <Ionicons name="close" size={18} color={colors.textDim} />
                  </Pressable>
                </View>

                {ex.showExNote ? (
                  <TextInput
                    style={styles.noteInput}
                    placeholder="Nota del ejercicio (agarre, pausa, sensaciones...)"
                    placeholderTextColor={colors.textDim}
                    value={ex.notes}
                    onChangeText={(v) =>
                      setActive({
                        ...active,
                        exercises: active.exercises.map((item) =>
                          item.localId === ex.localId ? { ...item, notes: v } : item
                        ),
                      })
                    }
                  />
                ) : null}

                <View style={styles.setHeaderRow}>
                  <Text style={[styles.colHead, { width: 32 }]}>SER</Text>
                  <Text style={[styles.colHead, { flex: 1.05 }]}>ANT</Text>
                  <Text style={[styles.colHead, { width: 54 }]}>KG</Text>
                  <Text style={[styles.colHead, { width: 48 }]}>REPS</Text>
                  <Text style={[styles.colHead, { width: 40 }]}>{prefs.effortMode}</Text>
                  <Text style={[styles.colHead, { width: 36 }]}>OK</Text>
                </View>

                {ex.sets.map((s, idx) => {
                  const workingNum = ex.sets.slice(0, idx + 1).filter((r) => r.setType !== 'W').length;
                  const label = s.setType === 'N' ? String(workingNum) : s.setType;
                  const prevTxt = s.prev
                    ? `${formatSetPreview(s.prev.weight_kg, s.prev.reps)}${s.prev.effort !== null ? ` @${s.prev.effort}` : ''}`
                    : s.targetReps
                    ? `Obj ${s.targetReps}`
                    : '—';

                  return (
                    <View key={s.localId} style={{ gap: 4 }}>
                      <View style={[styles.setRow, s.completed && styles.setRowDone]}>
                        <Pressable
                          style={styles.typePill}
                          onPress={() =>
                            setActive({
                              ...active,
                              exercises: active.exercises.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : {
                                      ...item,
                                      sets: item.sets.map((st) =>
                                        st.localId === s.localId ? { ...st, setType: nextSetType(st.setType) } : st
                                      ),
                                    }
                              ),
                            })
                          }
                          onLongPress={() =>
                            setActive({
                              ...active,
                              exercises: active.exercises.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : { ...item, sets: item.sets.filter((st) => st.localId !== s.localId) }
                              ),
                            })
                          }
                        >
                          <Text style={[styles.typeText, { color: SET_TYPE_COLOR[s.setType] }]}>{label}</Text>
                        </Pressable>

                        <Pressable
                          style={{ flex: 1.05, alignItems: 'center' }}
                          onPress={() =>
                            setActive({
                              ...active,
                              exercises: active.exercises.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : {
                                      ...item,
                                      sets: item.sets.map((st) =>
                                        st.localId === s.localId ? { ...st, showNote: !st.showNote } : st
                                      ),
                                    }
                              ),
                            })
                          }
                        >
                          <Text style={styles.prevText} numberOfLines={1}>{prevTxt}</Text>
                          <Text style={styles.restTiny}>
                            {s.restSeconds}s{s.notes ? ' · nota' : ''}
                          </Text>
                        </Pressable>

                        <TextInput
                          style={[styles.numInput, { width: 54 }]}
                          keyboardType="decimal-pad"
                          placeholder={
                            s.targetWeight !== null
                              ? String(s.targetWeight)
                              : s.prev
                              ? String(s.prev.weight_kg)
                              : '0'
                          }
                          placeholderTextColor={colors.textDim}
                          value={s.weight}
                          onChangeText={(v) =>
                            setActive({
                              ...active,
                              exercises: active.exercises.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : {
                                      ...item,
                                      sets: item.sets.map((st) =>
                                        st.localId === s.localId ? { ...st, weight: v } : st
                                      ),
                                    }
                              ),
                            })
                          }
                        />

                        <TextInput
                          style={[styles.numInput, { width: 48 }]}
                          keyboardType="number-pad"
                          placeholder={
                            s.targetReps ? s.targetReps : s.prev ? String(s.prev.reps) : '0'
                          }
                          placeholderTextColor={colors.textDim}
                          value={s.reps}
                          onChangeText={(v) =>
                            setActive({
                              ...active,
                              exercises: active.exercises.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : {
                                      ...item,
                                      sets: item.sets.map((st) =>
                                        st.localId === s.localId ? { ...st, reps: v } : st
                                      ),
                                    }
                              ),
                            })
                          }
                        />

                        <TextInput
                          style={[styles.numInput, { width: 40 }]}
                          keyboardType="decimal-pad"
                          placeholder={s.targetEffort !== null ? String(s.targetEffort) : '-'}
                          placeholderTextColor={colors.textDim}
                          value={s.effort}
                          onChangeText={(v) =>
                            setActive({
                              ...active,
                              exercises: active.exercises.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : {
                                      ...item,
                                      sets: item.sets.map((st) =>
                                        st.localId === s.localId ? { ...st, effort: v } : st
                                      ),
                                    }
                              ),
                            })
                          }
                        />

                        <Pressable
                          style={[styles.checkBtn, s.completed && styles.checkBtnDone]}
                          onPress={() => toggleActiveSetComplete(ex.localId, s.localId)}
                        >
                          <Ionicons
                            name="checkmark"
                            size={17}
                            color={s.completed ? '#052e16' : colors.textDim}
                          />
                        </Pressable>
                      </View>

                      {s.showNote ? (
                        <View style={styles.setNoteEditRow}>
                          <TextInput
                            style={[styles.noteInput, { flex: 1 }]}
                            placeholder="Nota de esta serie (ej. pausa 1s)..."
                            placeholderTextColor={colors.textDim}
                            value={s.notes}
                            onChangeText={(v) =>
                              setActive({
                                ...active,
                                exercises: active.exercises.map((item) =>
                                  item.localId !== ex.localId
                                    ? item
                                    : {
                                        ...item,
                                        sets: item.sets.map((st) =>
                                          st.localId === s.localId ? { ...st, notes: v } : st
                                        ),
                                      }
                                ),
                              })
                            }
                          />
                          <TextInput
                            style={[styles.numInput, { width: 58, height: 34 }]}
                            keyboardType="number-pad"
                            placeholder="seg"
                            placeholderTextColor={colors.textDim}
                            value={String(s.restSeconds)}
                            onChangeText={(v) =>
                              setActive({
                                ...active,
                                exercises: active.exercises.map((item) =>
                                  item.localId !== ex.localId
                                    ? item
                                    : {
                                        ...item,
                                        sets: item.sets.map((st) =>
                                          st.localId === s.localId
                                            ? { ...st, restSeconds: Math.max(0, parseIntSafe(v)) }
                                            : st
                                        ),
                                      }
                                ),
                              })
                            }
                          />
                        </View>
                      ) : null}
                    </View>
                  );
                })}

                <Pressable
                  style={styles.addSetBtn}
                  onPress={() =>
                    setActive({
                      ...active,
                      exercises: active.exercises.map((item) => {
                        if (item.localId !== ex.localId) return item;
                        const last = item.sets[item.sets.length - 1];
                        return {
                          ...item,
                          sets: [
                            ...item.sets,
                            {
                              localId: uid(),
                              setType: 'N',
                              weight: last?.weight ?? '',
                              reps: '',
                              effort: '',
                              targetWeight: last?.targetWeight ?? null,
                              targetReps: last?.targetReps ?? null,
                              targetEffort: null,
                              restSeconds: last?.restSeconds ?? 120,
                              notes: '',
                              showNote: false,
                              completed: false,
                            },
                          ],
                        };
                      }),
                    })
                  }
                >
                  <Ionicons name="add" size={16} color={colors.primary} />
                  <Text style={styles.addSetText}>Añadir serie</Text>
                </Pressable>
              </View>
            );
          })}

          <Pressable
            style={styles.secondaryBtn}
            onPress={() => {
              setPickerQuery('');
              setActivePickerVisible(true);
            }}
          >
            <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
            <Text style={styles.secondaryBtnText}>Añadir ejercicio</Text>
          </Pressable>

          <Text style={styles.hintText}>
            Toca ANT/Obj para editar la nota y segundos de descanso de esa serie. Toca SER para cambiar tipo (N/T/W/F); mantén pulsado para borrar serie.
          </Text>
        </ScrollView>

        {ssHint && !restEndMs ? (
          <View style={styles.ssToast}>
            <Ionicons name="link" size={16} color="#06b6d4" />
            <Text style={styles.ssToastText}>{ssHint}</Text>
          </View>
        ) : null}

        {restEndMs && restLeftSec > 0 ? (
          <View style={styles.restBar}>
            <View style={{ flex: 1 }}>
              <Text style={styles.restLabel} numberOfLines={1}>
                {restNextLabel || 'Descanso'}
              </Text>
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
              onPress={skipRest}
            >
              <Text style={[styles.restChipText, { color: '#fff' }]}>Saltar</Text>
            </Pressable>
            <View style={styles.restProgressTrack}>
              <View
                style={[
                  styles.restProgressFill,
                  { width: `${Math.min(100, (restLeftSec / Math.max(1, restTotalSec)) * 100)}%` },
                ]}
              />
            </View>
          </View>
        ) : null}

        <Modal
          visible={activePickerVisible}
          animationType="slide"
          onRequestClose={() => setActivePickerVisible(false)}
        >
          {renderInlinePicker('active', () => setActivePickerVisible(false))}
        </Modal>

        <WorkoutSettingsModal
          visible={settingsVisible}
          prefs={prefs}
          onChange={setPrefs}
          onClose={() => setSettingsVisible(false)}
        />
      </View>
    );
  }

  // ---------- VISTA 2: Hub Rutinas / Ejercicios / Historial ----------

  return (
    <View style={styles.root}>
      <View style={styles.topHeader}>
        <Text style={styles.screenTitle}>Entreno</Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Pressable style={styles.iconPill} onPress={() => setSettingsVisible(true)}>
            <Ionicons name="settings-outline" size={19} color={colors.text} />
          </Pressable>
          <Pressable style={styles.primaryPill} onPress={openNewRoutine}>
            <Ionicons name="add" size={18} color="#fff" />
            <Text style={styles.primaryPillText}>Rutina</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.segment}>
        {(
          [
            ['routines', `Rutinas (${routines.length})`],
            ['exercises', `Ejercicios (${catalog.length})`],
            ['history', `Historial (${history.length})`],
          ] as const
        ).map(([k, lbl]) => (
          <Pressable
            key={k}
            style={[styles.segBtn, subTab === k && styles.segBtnActive]}
            onPress={() => setSubTab(k)}
          >
            <Text style={[styles.segText, subTab === k && styles.segTextActive]} numberOfLines={1}>
              {lbl}
            </Text>
          </Pressable>
        ))}
      </View>

      {subTab === 'routines' ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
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
                Crea rutinas ilimitadas definiendo reps, peso, RIR/RPE y descanso por cada serie.
              </Text>
            </View>
          ) : (
            routines.map((r) => (
              <View key={r.id} style={styles.routineCard}>
                <View style={styles.routineHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.routineName}>{r.name}</Text>
                    <Text style={styles.routineSub}>
                      {r.exercises.length} ejercicios{r.notes ? ` · ${r.notes}` : ''}
                    </Text>
                  </View>
                  <Pressable onPress={() => openEditRoutine(r)} style={styles.iconBtn}>
                    <Ionicons name="create-outline" size={19} color={colors.textMuted} />
                  </Pressable>
                  <Pressable onPress={() => confirmDeleteRoutine(r)} style={styles.iconBtn}>
                    <Ionicons name="trash-outline" size={19} color={colors.danger} />
                  </Pressable>
                </View>

                <View style={{ gap: 3 }}>
                  {r.exercises.map((e) => (
                    <Text key={e.id} style={styles.routinePreview} numberOfLines={1}>
                      {e.superset_group ? `[SS ${e.superset_group}] ` : ''}
                      {e.exercise_name} — {e.sets.length} series
                      {e.sets.some((s) => s.set_type === 'T') ? ' (Top Set)' : ''}
                    </Text>
                  ))}
                </View>

                <Pressable style={styles.startBtn} onPress={() => startFromRoutine(r)}>
                  <Ionicons name="play" size={16} color="#fff" />
                  <Text style={styles.startBtnText}>Empezar rutina</Text>
                </Pressable>
              </View>
            ))
          )}
        </ScrollView>
      ) : subTab === 'exercises' ? (
        <View style={{ flex: 1 }}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color={colors.textDim} />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar ejercicio..."
              placeholderTextColor={colors.textDim}
              value={catQuery}
              onChangeText={setCatQuery}
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ maxHeight: 40, marginBottom: 8 }}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
          >
            {MUSCLE_GROUPS.map((g) => (
              <Pressable
                key={g}
                style={[styles.chip, catGroup === g && styles.chipActive]}
                onPress={() => setCatGroup(g)}
              >
                <Text style={[styles.chipText, catGroup === g && styles.chipTextActive]}>{g}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            <View style={styles.customExCard}>
              <Text style={styles.sectionMini}>Añadir ejercicio al catálogo</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Nombre nuevo ejercicio"
                  placeholderTextColor={colors.textDim}
                  value={catNewName}
                  onChangeText={setCatNewName}
                />
                <Pressable style={styles.primaryMiniBtn} onPress={handleCreateExerciseInTab}>
                  <Text style={styles.primaryMiniText}>Crear</Text>
                </Pressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 8 }}>
                {MUSCLE_GROUPS.filter((g) => g !== 'Todos').map((g) => (
                  <Pressable
                    key={g}
                    style={[styles.tinyChip, catNewGroup === g && styles.tinyChipActive]}
                    onPress={() => setCatNewGroup(g)}
                  >
                    <Text style={[styles.tinyChipText, catNewGroup === g && { color: colors.text }]}>
                      {g}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            {filteredTabCatalog.map((ex) => (
              <Pressable
                key={ex.id}
                style={styles.historyCard}
                onPress={() => setSelectedExercise(ex)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickerName}>{ex.name}</Text>
                  <Text style={styles.pickerGroup}>{ex.muscle_group}</Text>
                </View>
                <Ionicons name="trending-up-outline" size={18} color={colors.primary} style={{ marginRight: 6 }} />
                <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {history.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="time-outline" size={34} color={colors.textDim} />
              <Text style={styles.emptyTitle}>Aún sin sesiones</Text>
              <Text style={styles.emptyText}>Cuando termines un entreno aparecerá aquí.</Text>
            </View>
          ) : (
            history.map((s) => (
              <Pressable key={s.id} style={styles.historyCard} onPress={() => openHistoryDetail(s)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.routineName}>{s.routine_name}</Text>
                  <Text style={styles.routineSub}>{formatDateShort(s.finished_at)}</Text>
                  {s.notes ? <Text style={styles.sessionNotePreview} numberOfLines={1}>{s.notes}</Text> : null}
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
      )}

      {/* Modal: Editor de Rutina con series individuales */}
      <Modal
        visible={editorVisible}
        animationType="slide"
        onRequestClose={() => (editorShowPicker ? setEditorShowPicker(false) : setEditorVisible(false))}
      >
        {editorShowPicker ? (
          renderInlinePicker('routine', () => setEditorShowPicker(false))
        ) : (
          <View style={styles.modalRoot}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingRoutineId ? 'Editar rutina' : 'Nueva rutina'}
              </Text>
              <Pressable onPress={() => setEditorVisible(false)}>
                <Ionicons name="close" size={26} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
              <TextInput
                style={styles.input}
                placeholder="Nombre (ej. Torso A, Pierna Fuerza)"
                placeholderTextColor={colors.textDim}
                value={draftName}
                onChangeText={setDraftName}
              />
              <TextInput
                style={styles.input}
                placeholder="Notas de la rutina (opcional)"
                placeholderTextColor={colors.textDim}
                value={draftNotes}
                onChangeText={setDraftNotes}
              />

              {draftExercises.map((d, idx) => {
                const ssColor = d.supersetGroup ? SUPERSET_COLOR[d.supersetGroup] : undefined;
                return (
                  <View
                    key={d.localId}
                    style={[
                      styles.exCard,
                      ssColor ? { borderLeftWidth: 4, borderLeftColor: ssColor } : undefined,
                    ]}
                  >
                    <View style={styles.exCardHeader}>
                      <Text style={[styles.pickerName, { flex: 1 }]} numberOfLines={1}>
                        {idx + 1}. {d.name}
                      </Text>
                      <Pressable
                        style={styles.miniToolBtn}
                        onPress={() =>
                          setDraftExercises((prev) =>
                            prev.map((item) =>
                              item.localId === d.localId
                                ? { ...item, supersetGroup: nextSuperset(item.supersetGroup) }
                                : item
                            )
                          )
                        }
                      >
                        <Text style={[styles.ssMiniText, { color: ssColor ?? colors.textDim }]}>
                          {d.supersetGroup ? `SS ${d.supersetGroup}` : 'SS'}
                        </Text>
                      </Pressable>
                      <Pressable style={styles.miniToolBtn} onPress={() => moveDraftExercise(idx, -1)}>
                        <Ionicons name="chevron-up" size={18} color={idx === 0 ? colors.border : colors.textMuted} />
                      </Pressable>
                      <Pressable style={styles.miniToolBtn} onPress={() => moveDraftExercise(idx, 1)}>
                        <Ionicons
                          name="chevron-down"
                          size={18}
                          color={idx === draftExercises.length - 1 ? colors.border : colors.textMuted}
                        />
                      </Pressable>
                      <Pressable
                        style={styles.miniToolBtn}
                        onPress={() =>
                          setDraftExercises((prev) => prev.filter((item) => item.localId !== d.localId))
                        }
                      >
                        <Ionicons name="trash-outline" size={17} color={colors.danger} />
                      </Pressable>
                    </View>

                    <TextInput
                      style={styles.noteInput}
                      placeholder="Nota ejercicio (agarre, técnica, objetivo...)"
                      placeholderTextColor={colors.textDim}
                      value={d.notes}
                      onChangeText={(v) =>
                        setDraftExercises((prev) =>
                          prev.map((item) => (item.localId === d.localId ? { ...item, notes: v } : item))
                        )
                      }
                    />

                    <View style={styles.setHeaderRow}>
                      <Text style={[styles.colHead, { width: 32 }]}>SER</Text>
                      <Text style={[styles.colHead, { flex: 1 }]}>KG</Text>
                      <Text style={[styles.colHead, { flex: 1.1 }]}>REPS</Text>
                      <Text style={[styles.colHead, { width: 42 }]}>{prefs.effortMode}</Text>
                      <Text style={[styles.colHead, { width: 52 }]}>DESC s</Text>
                      <Text style={[styles.colHead, { width: 28 }]}></Text>
                    </View>

                    {d.sets.map((s, sIdx) => (
                      <View key={s.localId} style={{ gap: 4 }}>
                        <View style={styles.setRow}>
                          <Pressable
                            style={styles.typePill}
                            onPress={() =>
                              updateDraftSet(d.localId, s.localId, { setType: nextSetType(s.setType) })
                            }
                            onLongPress={() =>
                              setDraftExercises((prev) =>
                                prev.map((item) =>
                                  item.localId !== d.localId
                                    ? item
                                    : { ...item, sets: item.sets.filter((x) => x.localId !== s.localId) }
                                )
                              )
                            }
                          >
                            <Text style={[styles.typeText, { color: SET_TYPE_COLOR[s.setType] }]}>
                              {s.setType === 'N' ? String(sIdx + 1) : s.setType}
                            </Text>
                          </Pressable>

                          <TextInput
                            style={[styles.numInput, { flex: 1, width: undefined }]}
                            keyboardType="decimal-pad"
                            placeholder="opc"
                            placeholderTextColor={colors.textDim}
                            value={s.targetWeight}
                            onChangeText={(v) => updateDraftSet(d.localId, s.localId, { targetWeight: v })}
                          />
                          <TextInput
                            style={[styles.numInput, { flex: 1.1, width: undefined }]}
                            placeholder="6-8"
                            placeholderTextColor={colors.textDim}
                            value={s.targetReps}
                            onChangeText={(v) => updateDraftSet(d.localId, s.localId, { targetReps: v })}
                          />
                          <TextInput
                            style={[styles.numInput, { width: 42 }]}
                            keyboardType="decimal-pad"
                            placeholder="-"
                            placeholderTextColor={colors.textDim}
                            value={s.targetEffort}
                            onChangeText={(v) => updateDraftSet(d.localId, s.localId, { targetEffort: v })}
                          />
                          <TextInput
                            style={[styles.numInput, { width: 52 }]}
                            keyboardType="number-pad"
                            placeholder="120"
                            placeholderTextColor={colors.textDim}
                            value={s.restSeconds}
                            onChangeText={(v) => updateDraftSet(d.localId, s.localId, { restSeconds: v })}
                          />
                          <Pressable
                            style={{ width: 28, alignItems: 'center' }}
                            onPress={() => updateDraftSet(d.localId, s.localId, { showNote: !s.showNote })}
                          >
                            <Ionicons
                              name="document-text-outline"
                              size={16}
                              color={s.notes ? colors.primary : colors.textDim}
                            />
                          </Pressable>
                        </View>
                        {s.showNote ? (
                          <TextInput
                            style={styles.noteInput}
                            placeholder="Nota de esta serie (ej. Top Set, pausa 1s...)"
                            placeholderTextColor={colors.textDim}
                            value={s.notes}
                            onChangeText={(v) => updateDraftSet(d.localId, s.localId, { notes: v })}
                          />
                        ) : null}
                      </View>
                    ))}

                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
                      <Pressable style={[styles.addSetBtn, { flex: 1 }]} onPress={() => addDraftSet(d.localId)}>
                        <Ionicons name="add" size={16} color={colors.primary} />
                        <Text style={styles.addSetText}>Serie</Text>
                      </Pressable>
                      <Pressable
                        style={[styles.addSetBtn, { flex: 1.3 }]}
                        onPress={() =>
                          Alert.alert(
                            'Plantilla Top Set + Back-off',
                            'Reemplaza las series actuales de este ejercicio por: 2 aproximaciones (60/90s), 1 Top Set (240s) y 2 Back-off (150s).',
                            [
                              { text: 'Cancelar', style: 'cancel' },
                              {
                                text: 'Aplicar',
                                onPress: () =>
                                  setDraftExercises((prev) =>
                                    prev.map((item) =>
                                      item.localId === d.localId
                                        ? { ...item, sets: buildTopSetPreset() }
                                        : item
                                    )
                                  ),
                              },
                            ]
                          )
                        }
                      >
                        <Ionicons name="layers-outline" size={15} color={colors.warning} />
                        <Text style={[styles.addSetText, { color: colors.warning }]}>Top + Back-off</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}

              <Pressable
                style={styles.secondaryBtn}
                onPress={() => {
                  setPickerQuery('');
                  setEditorShowPicker(true);
                }}
              >
                <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
                <Text style={styles.secondaryBtnText}>Añadir ejercicio</Text>
              </Pressable>

              <Text style={styles.hintText}>
                Toca SER para alternar N / T (Top Set) / W (Calentamiento) / F (Fallo). Mantén pulsado SER para eliminar la fila. Pon 0 en DESC si enlazas superserie.
              </Text>

              <Pressable style={styles.saveFullBtn} onPress={handleSaveRoutine}>
                <Text style={styles.saveFullBtnText}>Guardar rutina</Text>
              </Pressable>
            </ScrollView>
          </View>
        )}
      </Modal>

      {/* Modal: Ver / Editar sesión del Historial */}
      <Modal
        visible={detailSession !== null}
        animationType="slide"
        onRequestClose={() => (detailMode === 'picker' ? setDetailMode('edit') : setDetailSession(null))}
      >
        {detailMode === 'picker' ? (
          renderInlinePicker('historyEdit', () => setDetailMode('edit'))
        ) : detailMode === 'edit' ? (
          <View style={styles.modalRoot}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Editar sesión</Text>
              <Pressable onPress={() => setDetailMode('view')}>
                <Ionicons name="close" size={26} color={colors.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
              <TextInput
                style={styles.input}
                value={editSessionName}
                onChangeText={setEditSessionName}
                placeholder="Nombre sesión"
                placeholderTextColor={colors.textDim}
              />
              <TextInput
                style={styles.input}
                value={editSessionNotes}
                onChangeText={setEditSessionNotes}
                placeholder="Notas de la sesión"
                placeholderTextColor={colors.textDim}
              />

              {editBlocks.map((ex) => (
                <View key={ex.localId} style={styles.exCard}>
                  <View style={styles.exCardHeader}>
                    <Text style={[styles.exTitle, { flex: 1 }]}>{ex.name}</Text>
                    <Pressable
                      onPress={() => setEditBlocks((prev) => prev.filter((item) => item.localId !== ex.localId))}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </Pressable>
                  </View>
                  <TextInput
                    style={styles.noteInput}
                    placeholder="Nota del ejercicio..."
                    placeholderTextColor={colors.textDim}
                    value={ex.notes}
                    onChangeText={(v) =>
                      setEditBlocks((prev) =>
                        prev.map((item) => (item.localId === ex.localId ? { ...item, notes: v } : item))
                      )
                    }
                  />
                  {ex.sets.map((s, idx) => (
                    <View key={s.localId} style={{ gap: 4 }}>
                      <View style={styles.setRow}>
                        <Pressable
                          style={styles.typePill}
                          onPress={() =>
                            setEditBlocks((prev) =>
                              prev.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : {
                                      ...item,
                                      sets: item.sets.map((st) =>
                                        st.localId === s.localId ? { ...st, setType: nextSetType(st.setType) } : st
                                      ),
                                    }
                              )
                            )
                          }
                        >
                          <Text style={[styles.typeText, { color: SET_TYPE_COLOR[s.setType] }]}>
                            {s.setType === 'N' ? String(idx + 1) : s.setType}
                          </Text>
                        </Pressable>
                        <TextInput
                          style={[styles.numInput, { flex: 1, width: undefined }]}
                          keyboardType="decimal-pad"
                          placeholder="kg"
                          placeholderTextColor={colors.textDim}
                          value={s.weight}
                          onChangeText={(v) =>
                            setEditBlocks((prev) =>
                              prev.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : {
                                      ...item,
                                      sets: item.sets.map((st) => (st.localId === s.localId ? { ...st, weight: v } : st)),
                                    }
                              )
                            )
                          }
                        />
                        <TextInput
                          style={[styles.numInput, { flex: 0.9, width: undefined }]}
                          keyboardType="number-pad"
                          placeholder="reps"
                          placeholderTextColor={colors.textDim}
                          value={s.reps}
                          onChangeText={(v) =>
                            setEditBlocks((prev) =>
                              prev.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : {
                                      ...item,
                                      sets: item.sets.map((st) => (st.localId === s.localId ? { ...st, reps: v } : st)),
                                    }
                              )
                            )
                          }
                        />
                        <TextInput
                          style={[styles.numInput, { width: 48 }]}
                          keyboardType="decimal-pad"
                          placeholder={prefs.effortMode}
                          placeholderTextColor={colors.textDim}
                          value={s.effort}
                          onChangeText={(v) =>
                            setEditBlocks((prev) =>
                              prev.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : {
                                      ...item,
                                      sets: item.sets.map((st) => (st.localId === s.localId ? { ...st, effort: v } : st)),
                                    }
                              )
                            )
                          }
                        />
                        <Pressable
                          onPress={() =>
                            setEditBlocks((prev) =>
                              prev.map((item) =>
                                item.localId !== ex.localId
                                  ? item
                                  : { ...item, sets: item.sets.filter((st) => st.localId !== s.localId) }
                              )
                            )
                          }
                        >
                          <Ionicons name="close-circle-outline" size={20} color={colors.textDim} />
                        </Pressable>
                      </View>
                      <TextInput
                        style={styles.noteInput}
                        placeholder="Nota serie (opcional)"
                        placeholderTextColor={colors.textDim}
                        value={s.notes}
                        onChangeText={(v) =>
                          setEditBlocks((prev) =>
                            prev.map((item) =>
                              item.localId !== ex.localId
                                ? item
                                : {
                                    ...item,
                                    sets: item.sets.map((st) => (st.localId === s.localId ? { ...st, notes: v } : st)),
                                  }
                            )
                          )
                        }
                      />
                    </View>
                  ))}
                  <Pressable
                    style={styles.addSetBtn}
                    onPress={() =>
                      setEditBlocks((prev) =>
                        prev.map((item) =>
                          item.localId !== ex.localId
                            ? item
                            : {
                                ...item,
                                sets: [
                                  ...item.sets,
                                  {
                                    localId: uid(),
                                    setType: 'N',
                                    weight: item.sets[item.sets.length - 1]?.weight ?? '',
                                    reps: '',
                                    effort: '',
                                    targetWeight: null,
                                    targetReps: null,
                                    targetEffort: null,
                                    restSeconds: 120,
                                    notes: '',
                                    showNote: false,
                                    completed: true,
                                  },
                                ],
                              }
                        )
                      )
                    }
                  >
                    <Ionicons name="add" size={16} color={colors.primary} />
                    <Text style={styles.addSetText}>Añadir serie</Text>
                  </Pressable>
                </View>
              ))}

              <Pressable
                style={styles.secondaryBtn}
                onPress={() => {
                  setPickerQuery('');
                  setDetailMode('picker');
                }}
              >
                <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
                <Text style={styles.secondaryBtnText}>Añadir ejercicio</Text>
              </Pressable>

              <Pressable style={styles.saveFullBtn} onPress={saveHistoryEdit}>
                <Text style={styles.saveFullBtnText}>Guardar cambios</Text>
              </Pressable>
            </ScrollView>
          </View>
        ) : (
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
              <Pressable style={styles.iconBtn} onPress={enterHistoryEdit}>
                <Ionicons name="create-outline" size={21} color={colors.primary} />
              </Pressable>
              <Pressable onPress={() => setDetailSession(null)}>
                <Ionicons name="close" size={26} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
              {detailSession?.notes ? (
                <View style={styles.noteBanner}>
                  <Text style={styles.noteBannerText}>“{detailSession.notes}”</Text>
                </View>
              ) : null}

              {groupedDetail.map((g) => {
                const ssColor = g.supersetGroup ? SUPERSET_COLOR[g.supersetGroup] : undefined;
                return (
                  <View
                    key={`${g.exerciseId}-${g.name}`}
                    style={[
                      styles.exCard,
                      ssColor ? { borderLeftWidth: 4, borderLeftColor: ssColor } : undefined,
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.exTitle}>{g.name}</Text>
                      {g.supersetGroup ? (
                        <Text style={[styles.ssBadge, { backgroundColor: ssColor }]}>
                          SS {g.supersetGroup}
                        </Text>
                      ) : null}
                    </View>
                    {g.notes ? <Text style={styles.exNoteView}>“{g.notes}”</Text> : null}
                    {g.sets.map((s, idx) => {
                      const e1 = s.set_type === 'W' ? 0 : calcE1RM(s.weight_kg, s.reps);
                      return (
                        <View key={s.id} style={styles.detailSetBlock}>
                          <View style={styles.detailSetRow}>
                            <Text style={[styles.detailType, { color: SET_TYPE_COLOR[s.set_type] }]}>
                              {s.set_type === 'N' ? `#${idx + 1}` : s.set_type}
                            </Text>
                            <Text style={styles.detailValue}>
                              {formatWeight(s.weight_kg)} kg × {s.reps}
                              {s.effort !== null ? ` · ${s.effort_type ?? 'RIR'} ${s.effort}` : ''}
                            </Text>
                            <Text style={styles.detailE1rm}>
                              {e1 > 0 ? `e1RM ${formatWeight(e1)}` : ''}
                            </Text>
                          </View>
                          {s.notes ? <Text style={styles.detailNote}>↳ {s.notes}</Text> : null}
                        </View>
                      );
                    })}
                  </View>
                );
              })}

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
        )}
      </Modal>

      <ExerciseDetailModal
        exercise={selectedExercise}
        onClose={() => setSelectedExercise(null)}
        onChanged={refreshData}
      />

      <WorkoutSettingsModal
        visible={settingsVisible}
        prefs={prefs}
        onChange={setPrefs}
        onClose={() => setSettingsVisible(false)}
      />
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
  iconPill: {
    backgroundColor: colors.surface,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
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
  segText: { color: colors.textMuted, fontWeight: '600', fontSize: 12 },
  segTextActive: { color: colors.text },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 110, gap: 12 },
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
  sessionNotePreview: { color: colors.textMuted, fontSize: 12, fontStyle: 'italic', marginTop: 3 },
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
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  activeTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  activeMeta: { color: colors.primary, fontSize: 11, fontWeight: '600', marginTop: 2 },
  discardBtn: { padding: 7, borderRadius: 10, backgroundColor: colors.dangerSoft },
  finishBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.success },
  finishBtnText: { color: '#052e16', fontWeight: '800', fontSize: 13 },
  exCard: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 11,
    gap: 7,
    borderWidth: 1,
    borderColor: colors.border,
  },
  exCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  exTitle: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  miniToolBtn: { paddingHorizontal: 5, paddingVertical: 4 },
  ssBadge: {
    color: '#0b0f17',
    fontSize: 10,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    overflow: 'hidden',
  },
  ssMiniText: { fontSize: 11, fontWeight: '800' },
  setHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 1 },
  colHead: { color: colors.textDim, fontSize: 9, fontWeight: '700', textAlign: 'center' },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingHorizontal: 1,
    borderRadius: 8,
  },
  setRowDone: { backgroundColor: colors.successSoft },
  typePill: {
    width: 32,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeText: { fontWeight: '800', fontSize: 13 },
  prevText: { color: colors.textMuted, fontSize: 11, fontWeight: '600', textAlign: 'center' },
  restTiny: { color: colors.textDim, fontSize: 9, textAlign: 'center' },
  numInput: {
    width: 54,
    height: 36,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: 8,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
  },
  checkBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBtnDone: { backgroundColor: colors.success },
  noteInput: {
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12,
  },
  setNoteEditRow: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingLeft: 37 },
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
  addSetText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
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
  ssToast: {
    position: 'absolute',
    bottom: 14,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surfaceAlt,
    borderColor: '#06b6d4',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  ssToastText: { color: colors.text, fontSize: 13, fontWeight: '600', flex: 1 },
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
    gap: 7,
    borderWidth: 1,
    borderColor: colors.primary,
    overflow: 'hidden',
  },
  restLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  restClock: { color: colors.text, fontSize: 20, fontWeight: '800' },
  restChip: {
    backgroundColor: colors.surface,
    paddingHorizontal: 9,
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
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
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
  saveFullBtn: {
    backgroundColor: colors.success,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  saveFullBtnText: { color: '#052e16', fontWeight: '800', fontSize: 15 },
  noteBanner: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 12,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
  },
  noteBannerText: { color: colors.textMuted, fontSize: 13, fontStyle: 'italic' },
  exNoteView: { color: colors.textMuted, fontSize: 12, fontStyle: 'italic' },
  detailSetBlock: { paddingVertical: 3 },
  detailSetRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  detailType: { width: 32, fontWeight: '700', fontSize: 13 },
  detailValue: { flex: 1, color: colors.text, fontSize: 14 },
  detailE1rm: { color: colors.purple, fontSize: 11, fontWeight: '700' },
  detailNote: { color: colors.textMuted, fontSize: 11, marginLeft: 42, marginTop: 1 },
});