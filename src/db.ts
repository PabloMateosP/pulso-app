import * as SQLite from 'expo-sqlite';
import {
  EffortMode,
  Exercise,
  ExerciseHistorySession,
  ExerciseStats,
  FocusSession,
  MacroGoals,
  Meal,
  MealSlot,
  MealTemplate,
  PrevSet,
  RestSoundId,
  RestVibrationId,
  Routine,
  RoutineExercise,
  RoutineExerciseInput,
  RoutineSet,
  SaveWorkoutResult,
  SetType,
  SupersetGroup,
  Task,
  TaskPriority,
  WorkoutPrefs,
  WorkoutSessionSummary,
  WorkoutSetDetail,
} from './types';
import { calcE1RM } from './utils';

const db = SQLite.openDatabaseSync('pulso.db');

const SEED_EXERCISES: Array<[string, string]> = [
  ['Press banca con barra', 'Pecho'],
  ['Press inclinado mancuernas', 'Pecho'],
  ['Aperturas en polea', 'Pecho'],
  ['Sentadilla libre', 'Pierna'],
  ['Peso muerto rumano', 'Pierna'],
  ['Prensa de piernas', 'Pierna'],
  ['Femoral tumbado', 'Pierna'],
  ['Extensión de cuádriceps', 'Pierna'],
  ['Gemelo en máquina', 'Pierna'],
  ['Dominadas', 'Espalda'],
  ['Jalón al pecho', 'Espalda'],
  ['Remo con barra', 'Espalda'],
  ['Remo en polea baja', 'Espalda'],
  ['Press militar con barra', 'Hombro'],
  ['Elevaciones laterales', 'Hombro'],
  ['Face pull', 'Hombro'],
  ['Curl bíceps con barra', 'Brazo'],
  ['Curl martillo', 'Brazo'],
  ['Extensión tríceps en polea', 'Brazo'],
  ['Press francés', 'Brazo'],
  ['Crunch en polea', 'Core'],
];

function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.getAllSync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) {
    db.execSync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initDb(): void {
  db.execSync('PRAGMA journal_mode = WAL;');
  db.execSync('PRAGMA foreign_keys = ON;');

  db.execSync(`
    CREATE TABLE IF NOT EXISTS exercises (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      muscle_group TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS routines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS routine_exercises (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      routine_id INTEGER NOT NULL,
      exercise_id INTEGER NOT NULL,
      default_sets INTEGER NOT NULL DEFAULT 3,
      rest_seconds INTEGER NOT NULL DEFAULT 120,
      position INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      superset_group TEXT,
      FOREIGN KEY (routine_id) REFERENCES routines(id) ON DELETE CASCADE,
      FOREIGN KEY (exercise_id) REFERENCES exercises(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS routine_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      routine_exercise_id INTEGER NOT NULL,
      set_order INTEGER NOT NULL,
      set_type TEXT NOT NULL DEFAULT 'N',
      target_weight REAL,
      target_reps TEXT,
      target_effort REAL,
      rest_seconds INTEGER NOT NULL DEFAULT 120,
      notes TEXT,
      FOREIGN KEY (routine_exercise_id) REFERENCES routine_exercises(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workout_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      routine_id INTEGER,
      routine_name TEXT NOT NULL,
      notes TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT NOT NULL,
      duration_sec INTEGER NOT NULL,
      total_volume REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS workout_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      exercise_id INTEGER NOT NULL,
      exercise_name TEXT NOT NULL,
      set_type TEXT NOT NULL DEFAULT 'N',
      weight_kg REAL NOT NULL,
      reps INTEGER NOT NULL,
      set_order INTEGER NOT NULL,
      effort REAL,
      effort_type TEXT,
      notes TEXT,
      superset_group TEXT,
      target_reps TEXT,
      rest_seconds INTEGER,
      FOREIGN KEY (session_id) REFERENCES workout_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workout_exercise_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      exercise_id INTEGER NOT NULL,
      notes TEXT,
      UNIQUE(session_id, exercise_id),
      FOREIGN KEY (session_id) REFERENCES workout_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS meals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_key TEXT NOT NULL,
      slot TEXT NOT NULL,
      name TEXT NOT NULL,
      calories INTEGER NOT NULL,
      protein REAL NOT NULL,
      carbs REAL NOT NULL,
      fat REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meal_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slot TEXT NOT NULL,
      calories INTEGER NOT NULL,
      protein REAL NOT NULL,
      carbs REAL NOT NULL,
      fat REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS focus_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_key TEXT NOT NULL,
      label TEXT NOT NULL,
      duration_min INTEGER NOT NULL,
      finished_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_key TEXT NOT NULL,
      title TEXT NOT NULL,
      due_time TEXT,
      priority TEXT NOT NULL DEFAULT 'Media',
      done INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  // Migraciones seguras para instalaciones previas (v0.1.0)
  ensureColumn('routine_exercises', 'notes', 'TEXT');
  ensureColumn('routine_exercises', 'superset_group', 'TEXT');
  ensureColumn('workout_sessions', 'notes', 'TEXT');
  ensureColumn('workout_sets', 'effort', 'REAL');
  ensureColumn('workout_sets', 'effort_type', 'TEXT');
  ensureColumn('workout_sets', 'notes', 'TEXT');
  ensureColumn('workout_sets', 'superset_group', 'TEXT');
  ensureColumn('workout_sets', 'target_reps', 'TEXT');
  ensureColumn('workout_sets', 'rest_seconds', 'INTEGER');

  // Backfill de routine_sets para rutinas creadas antes de esta actualización
  const legacyExercises = db.getAllSync<{
    id: number;
    default_sets: number;
    rest_seconds: number;
  }>(
    `SELECT re.id, re.default_sets, re.rest_seconds
     FROM routine_exercises re
     LEFT JOIN routine_sets rs ON rs.routine_exercise_id = re.id
     WHERE rs.id IS NULL`
  );
  if (legacyExercises.length > 0) {
    db.withTransactionSync(() => {
      for (const re of legacyExercises) {
        const count = Math.max(1, re.default_sets || 3);
        const rest = Math.max(0, re.rest_seconds ?? 120);
        for (let i = 0; i < count; i += 1) {
          db.runSync(
            `INSERT INTO routine_sets (routine_exercise_id, set_order, set_type, rest_seconds)
             VALUES (?, ?, 'N', ?)`,
            re.id,
            i,
            rest
          );
        }
      }
    });
  }

  const count = db.getFirstSync<{ c: number }>('SELECT COUNT(*) AS c FROM exercises');
  if (!count || count.c === 0) {
    db.withTransactionSync(() => {
      for (const [name, muscle] of SEED_EXERCISES) {
        db.runSync(
          'INSERT OR IGNORE INTO exercises (name, muscle_group) VALUES (?, ?)',
          name,
          muscle
        );
      }
    });
  }
}

// ---------- Preferencias de Entreno ----------

export function getWorkoutPrefs(): WorkoutPrefs {
  const rows = db.getAllSync<{ key: string; value: string }>(
    `SELECT key, value FROM settings
     WHERE key IN ('effort_mode','rest_sound','rest_vibration','rest_notifications')`
  );
  const map: Record<string, string> = {};
  rows.forEach((r) => {
    map[r.key] = r.value;
  });
  return {
    effortMode: (map.effort_mode === 'RPE' ? 'RPE' : 'RIR') as EffortMode,
    restSound: (['pitido', 'campana', 'pulso', 'sistema', 'silencio'].includes(map.rest_sound)
      ? map.rest_sound
      : 'campana') as RestSoundId,
    restVibration: (['doble', 'corto', 'largo', 'apagada'].includes(map.rest_vibration)
      ? map.rest_vibration
      : 'doble') as RestVibrationId,
    restNotifications: map.rest_notifications !== '0',
  };
}

export function saveWorkoutPrefs(prefs: WorkoutPrefs): void {
  db.withTransactionSync(() => {
    db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'effort_mode', prefs.effortMode);
    db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'rest_sound', prefs.restSound);
    db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'rest_vibration', prefs.restVibration);
    db.runSync(
      'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
      'rest_notifications',
      prefs.restNotifications ? '1' : '0'
    );
  });
}

// ---------- Ejercicios ----------

export function getExercises(): Exercise[] {
  return db.getAllSync<Exercise>(
    'SELECT id, name, muscle_group FROM exercises ORDER BY muscle_group ASC, name ASC'
  );
}

export function addExercise(name: string, muscleGroup: string): Exercise {
  const cleanName = name.trim();
  const cleanGroup = muscleGroup.trim() || 'Otros';
  const existing = db.getFirstSync<Exercise>(
    'SELECT id, name, muscle_group FROM exercises WHERE LOWER(name) = LOWER(?)',
    cleanName
  );
  if (existing) return existing;

  const res = db.runSync(
    'INSERT INTO exercises (name, muscle_group) VALUES (?, ?)',
    cleanName,
    cleanGroup
  );
  return { id: res.lastInsertRowId, name: cleanName, muscle_group: cleanGroup };
}

export function updateExercise(id: number, name: string, muscleGroup: string): { ok: boolean; error?: string } {
  const cleanName = name.trim();
  const cleanGroup = muscleGroup.trim() || 'Otros';
  if (!cleanName) return { ok: false, error: 'El nombre no puede estar vacío.' };
  const clash = db.getFirstSync<{ id: number }>(
    'SELECT id FROM exercises WHERE LOWER(name) = LOWER(?) AND id != ?',
    cleanName,
    id
  );
  if (clash) return { ok: false, error: 'Ya existe otro ejercicio con ese nombre.' };

  db.withTransactionSync(() => {
    db.runSync('UPDATE exercises SET name = ?, muscle_group = ? WHERE id = ?', cleanName, cleanGroup, id);
    db.runSync('UPDATE workout_sets SET exercise_name = ? WHERE exercise_id = ?', cleanName, id);
  });
  return { ok: true };
}

export function getExerciseUsage(id: number): { routines: number; sessions: number } {
  const r = db.getFirstSync<{ c: number }>(
    'SELECT COUNT(DISTINCT routine_id) AS c FROM routine_exercises WHERE exercise_id = ?',
    id
  );
  const s = db.getFirstSync<{ c: number }>(
    'SELECT COUNT(DISTINCT session_id) AS c FROM workout_sets WHERE exercise_id = ?',
    id
  );
  return { routines: r?.c ?? 0, sessions: s?.c ?? 0 };
}

export function deleteExercise(id: number): void {
  db.runSync('DELETE FROM exercises WHERE id = ?', id);
}

// ---------- Rutinas con series individuales ----------

export function getRoutines(): Routine[] {
  const rows = db.getAllSync<{ id: number; name: string; notes: string | null }>(
    'SELECT id, name, notes FROM routines ORDER BY id DESC'
  );
  return rows.map((r) => {
    const exRows = db.getAllSync<Omit<RoutineExercise, 'sets'>>(
      `SELECT re.id, re.routine_id, re.exercise_id, e.name AS exercise_name,
              e.muscle_group, re.default_sets, re.rest_seconds, re.position,
              re.notes, re.superset_group
       FROM routine_exercises re
       JOIN exercises e ON e.id = re.exercise_id
       WHERE re.routine_id = ?
       ORDER BY re.position ASC`,
      r.id
    );
    const exercises: RoutineExercise[] = exRows.map((ex) => {
      const sets = db.getAllSync<RoutineSet>(
        `SELECT id, routine_exercise_id, set_order, set_type, target_weight,
                target_reps, target_effort, rest_seconds, notes
         FROM routine_sets
         WHERE routine_exercise_id = ?
         ORDER BY set_order ASC`,
        ex.id
      );
      return { ...ex, sets };
    });
    return { ...r, exercises };
  });
}

export function saveRoutine(
  routineId: number | null,
  name: string,
  notes: string,
  items: RoutineExerciseInput[]
): number {
  let targetId = routineId ?? 0;
  db.withTransactionSync(() => {
    if (routineId === null) {
      const res = db.runSync(
        'INSERT INTO routines (name, notes, created_at) VALUES (?, ?, ?)',
        name.trim(),
        notes.trim() || null,
        new Date().toISOString()
      );
      targetId = res.lastInsertRowId;
    } else {
      db.runSync(
        'UPDATE routines SET name = ?, notes = ? WHERE id = ?',
        name.trim(),
        notes.trim() || null,
        routineId
      );
      db.runSync('DELETE FROM routine_exercises WHERE routine_id = ?', routineId);
    }

    items.forEach((item, idx) => {
      const firstRest = item.sets[0]?.rest_seconds ?? 120;
      const reRes = db.runSync(
        `INSERT INTO routine_exercises
           (routine_id, exercise_id, default_sets, rest_seconds, position, notes, superset_group)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        targetId,
        item.exercise_id,
        Math.max(1, item.sets.length),
        Math.max(0, firstRest),
        idx,
        item.notes?.trim() || null,
        item.superset_group || null
      );
      const reId = reRes.lastInsertRowId;

      item.sets.forEach((s, sIdx) => {
        db.runSync(
          `INSERT INTO routine_sets
             (routine_exercise_id, set_order, set_type, target_weight, target_reps, target_effort, rest_seconds, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          reId,
          sIdx,
          s.set_type,
          s.target_weight,
          s.target_reps?.trim() || null,
          s.target_effort,
          Math.max(0, Math.round(s.rest_seconds)),
          s.notes?.trim() || null
        );
      });
    });
  });
  return targetId;
}

export function deleteRoutine(id: number): void {
  db.runSync('DELETE FROM routines WHERE id = ?', id);
}

// ---------- Entrenos, PRs e historial ----------

export function getLastSetsForExercise(exerciseId: number): PrevSet[] {
  const latest = db.getFirstSync<{ session_id: number }>(
    `SELECT ws.session_id
     FROM workout_sets ws
     JOIN workout_sessions s ON s.id = ws.session_id
     WHERE ws.exercise_id = ?
     ORDER BY s.finished_at DESC
     LIMIT 1`,
    exerciseId
  );
  if (!latest) return [];

  return db.getAllSync<PrevSet>(
    `SELECT set_type, weight_kg, reps, effort, effort_type, notes
     FROM workout_sets
     WHERE session_id = ? AND exercise_id = ?
     ORDER BY set_order ASC`,
    latest.session_id,
    exerciseId
  );
}

export interface SaveWorkoutExerciseInput {
  exerciseId: number;
  exerciseName: string;
  exerciseNotes: string | null;
  supersetGroup: SupersetGroup | null;
  sets: Array<{
    setType: SetType;
    weightKg: number;
    reps: number;
    effort: number | null;
    effortType: EffortMode | null;
    notes: string | null;
    targetReps: string | null;
    restSeconds: number | null;
  }>;
}

export interface SaveWorkoutInput {
  routineId: number | null;
  routineName: string;
  sessionNotes: string | null;
  startedAt: string;
  durationSec: number;
  exercises: SaveWorkoutExerciseInput[];
}

export function saveWorkoutSession(input: SaveWorkoutInput): SaveWorkoutResult {
  let sessionId = 0;
  let totalVolume = 0;
  const weightPRs: string[] = [];
  const e1rmPRs: string[] = [];
  const volumePRs: string[] = [];
  const finishedAt = new Date().toISOString();

  db.withTransactionSync(() => {
    for (const ex of input.exercises) {
      const prevRows = db.getAllSync<{ weight_kg: number; reps: number }>(
        `SELECT weight_kg, reps FROM workout_sets WHERE exercise_id = ? AND set_type != 'W'`,
        ex.exerciseId
      );

      let prevMaxW = 0;
      let prevBestE1rm = 0;
      let prevBestSetVol = 0;
      for (const pr of prevRows) {
        if (pr.weight_kg > prevMaxW) prevMaxW = pr.weight_kg;
        const e = calcE1RM(pr.weight_kg, pr.reps);
        if (e > prevBestE1rm) prevBestE1rm = e;
        const v = pr.weight_kg * pr.reps;
        if (v > prevBestSetVol) prevBestSetVol = v;
      }

      let nowMaxW = 0;
      let nowBestE1rm = 0;
      let nowBestSetVol = 0;
      for (const s of ex.sets) {
        if (s.setType !== 'W') {
          const v = s.weightKg * s.reps;
          totalVolume += v;
          if (s.reps > 0 && s.weightKg > nowMaxW) nowMaxW = s.weightKg;
          const e = calcE1RM(s.weightKg, s.reps);
          if (e > nowBestE1rm) nowBestE1rm = e;
          if (v > nowBestSetVol) nowBestSetVol = v;
        }
      }

      if (prevRows.length > 0) {
        if (nowMaxW > prevMaxW + 0.01) weightPRs.push(ex.exerciseName);
        if (nowBestE1rm > prevBestE1rm + 0.05) e1rmPRs.push(ex.exerciseName);
        if (nowBestSetVol > prevBestSetVol + 0.5) volumePRs.push(ex.exerciseName);
      }
    }

    const res = db.runSync(
      `INSERT INTO workout_sessions (routine_id, routine_name, notes, started_at, finished_at, duration_sec, total_volume)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      input.routineId,
      input.routineName.trim() || 'Entreno libre',
      input.sessionNotes?.trim() || null,
      input.startedAt,
      finishedAt,
      Math.max(1, Math.round(input.durationSec)),
      Math.round(totalVolume)
    );
    sessionId = res.lastInsertRowId;

    let order = 0;
    for (const ex of input.exercises) {
      if (ex.exerciseNotes?.trim()) {
        db.runSync(
          `INSERT OR REPLACE INTO workout_exercise_notes (session_id, exercise_id, notes)
           VALUES (?, ?, ?)`,
          sessionId,
          ex.exerciseId,
          ex.exerciseNotes.trim()
        );
      }
      for (const s of ex.sets) {
        order += 1;
        db.runSync(
          `INSERT INTO workout_sets
             (session_id, exercise_id, exercise_name, set_type, weight_kg, reps, set_order,
              effort, effort_type, notes, superset_group, target_reps, rest_seconds)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          sessionId,
          ex.exerciseId,
          ex.exerciseName,
          s.setType,
          s.weightKg,
          s.reps,
          order,
          s.effort,
          s.effort !== null ? s.effortType : null,
          s.notes?.trim() || null,
          ex.supersetGroup || null,
          s.targetReps || null,
          s.restSeconds
        );
      }
    }
  });

  return {
    sessionId,
    totalVolume: Math.round(totalVolume),
    weightPRs,
    e1rmPRs,
    volumePRs,
  };
}

export function updateWorkoutSession(
  sessionId: number,
  routineName: string,
  sessionNotes: string | null,
  exercises: SaveWorkoutExerciseInput[]
): number {
  let totalVolume = 0;
  db.withTransactionSync(() => {
    for (const ex of exercises) {
      for (const s of ex.sets) {
        if (s.setType !== 'W') totalVolume += s.weightKg * s.reps;
      }
    }

    db.runSync(
      `UPDATE workout_sessions SET routine_name = ?, notes = ?, total_volume = ? WHERE id = ?`,
      routineName.trim() || 'Entreno libre',
      sessionNotes?.trim() || null,
      Math.round(totalVolume),
      sessionId
    );
    db.runSync('DELETE FROM workout_sets WHERE session_id = ?', sessionId);
    db.runSync('DELETE FROM workout_exercise_notes WHERE session_id = ?', sessionId);

    let order = 0;
    for (const ex of exercises) {
      if (ex.exerciseNotes?.trim()) {
        db.runSync(
          `INSERT OR REPLACE INTO workout_exercise_notes (session_id, exercise_id, notes)
           VALUES (?, ?, ?)`,
          sessionId,
          ex.exerciseId,
          ex.exerciseNotes.trim()
        );
      }
      for (const s of ex.sets) {
        order += 1;
        db.runSync(
          `INSERT INTO workout_sets
             (session_id, exercise_id, exercise_name, set_type, weight_kg, reps, set_order,
              effort, effort_type, notes, superset_group, target_reps, rest_seconds)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          sessionId,
          ex.exerciseId,
          ex.exerciseName,
          s.setType,
          s.weightKg,
          s.reps,
          order,
          s.effort,
          s.effort !== null ? s.effortType : null,
          s.notes?.trim() || null,
          ex.supersetGroup || null,
          s.targetReps || null,
          s.restSeconds
        );
      }
    }
  });
  return Math.round(totalVolume);
}

export function getWorkoutHistory(limit = 50): WorkoutSessionSummary[] {
  return db.getAllSync<WorkoutSessionSummary>(
    `SELECT s.id, s.routine_name, s.notes, s.started_at, s.finished_at, s.duration_sec, s.total_volume,
            COUNT(ws.id) AS set_count
     FROM workout_sessions s
     LEFT JOIN workout_sets ws ON ws.session_id = s.id
     GROUP BY s.id
     ORDER BY s.finished_at DESC
     LIMIT ?`,
    limit
  );
}

export function getWorkoutDetails(sessionId: number): WorkoutSetDetail[] {
  return db.getAllSync<WorkoutSetDetail>(
    `SELECT id, exercise_id, exercise_name, set_type, weight_kg, reps, set_order,
            effort, effort_type, notes, superset_group, target_reps, rest_seconds
     FROM workout_sets
     WHERE session_id = ?
     ORDER BY set_order ASC`,
    sessionId
  );
}

export function getWorkoutExerciseNotes(sessionId: number): Record<number, string> {
  const rows = db.getAllSync<{ exercise_id: number; notes: string | null }>(
    'SELECT exercise_id, notes FROM workout_exercise_notes WHERE session_id = ?',
    sessionId
  );
  const map: Record<number, string> = {};
  for (const r of rows) {
    if (r.notes) map[r.exercise_id] = r.notes;
  }
  return map;
}

export function deleteWorkoutSession(sessionId: number): void {
  db.runSync('DELETE FROM workout_sessions WHERE id = ?', sessionId);
}

export function getExerciseHistory(exerciseId: number): {
  stats: ExerciseStats;
  sessions: ExerciseHistorySession[];
} {
  const rows = db.getAllSync<
    WorkoutSetDetail & {
      session_id: number;
      routine_name: string;
      finished_at: string;
      exercise_notes: string | null;
    }
  >(
    `SELECT ws.id, ws.exercise_id, ws.exercise_name, ws.set_type, ws.weight_kg, ws.reps,
            ws.set_order, ws.effort, ws.effort_type, ws.notes, ws.superset_group,
            ws.target_reps, ws.rest_seconds,
            s.id AS session_id, s.routine_name, s.finished_at,
            wen.notes AS exercise_notes
     FROM workout_sets ws
     JOIN workout_sessions s ON s.id = ws.session_id
     LEFT JOIN workout_exercise_notes wen
       ON wen.session_id = ws.session_id AND wen.exercise_id = ws.exercise_id
     WHERE ws.exercise_id = ?
     ORDER BY s.finished_at DESC, ws.set_order ASC`,
    exerciseId
  );

  const bySession = new Map<number, ExerciseHistorySession>();
  let bestWeight = 0;
  let bestE1rm = 0;
  let bestSetVolume = 0;

  for (const r of rows) {
    let entry = bySession.get(r.session_id);
    if (!entry) {
      entry = {
        session_id: r.session_id,
        routine_name: r.routine_name,
        finished_at: r.finished_at,
        exercise_notes: r.exercise_notes,
        max_weight: 0,
        best_e1rm: 0,
        total_volume: 0,
        sets: [],
      };
      bySession.set(r.session_id, entry);
    }
    entry.sets.push({
      id: r.id,
      exercise_id: r.exercise_id,
      exercise_name: r.exercise_name,
      set_type: r.set_type,
      weight_kg: r.weight_kg,
      reps: r.reps,
      set_order: r.set_order,
      effort: r.effort,
      effort_type: r.effort_type,
      notes: r.notes,
      superset_group: r.superset_group,
      target_reps: r.target_reps,
      rest_seconds: r.rest_seconds,
    });

    if (r.set_type !== 'W') {
      const vol = r.weight_kg * r.reps;
      const e1rm = calcE1RM(r.weight_kg, r.reps);
      entry.total_volume += vol;
      if (r.reps > 0 && r.weight_kg > entry.max_weight) entry.max_weight = r.weight_kg;
      if (e1rm > entry.best_e1rm) entry.best_e1rm = e1rm;

      if (r.reps > 0 && r.weight_kg > bestWeight) bestWeight = r.weight_kg;
      if (e1rm > bestE1rm) bestE1rm = e1rm;
      if (vol > bestSetVolume) bestSetVolume = vol;
    }
  }

  const sessions = Array.from(bySession.values()).map((s) => ({
    ...s,
    total_volume: Math.round(s.total_volume),
  }));

  return {
    stats: {
      totalSessions: sessions.length,
      bestWeight,
      bestE1rm,
      bestSetVolume: Math.round(bestSetVolume),
    },
    sessions,
  };
}

// ---------- Comida y objetivos ----------

export function getMacroGoals(): MacroGoals {
  const rows = db.getAllSync<{ key: string; value: string }>(
    `SELECT key, value FROM settings WHERE key IN ('goal_kcal','goal_p','goal_c','goal_f')`
  );
  const map: Record<string, number> = {};
  rows.forEach((r) => {
    map[r.key] = Number(r.value);
  });
  return {
    calories: map.goal_kcal || 2800,
    protein: map.goal_p || 160,
    carbs: map.goal_c || 340,
    fat: map.goal_f || 85,
  };
}

export function saveMacroGoals(goals: MacroGoals): void {
  db.withTransactionSync(() => {
    db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'goal_kcal', String(goals.calories));
    db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'goal_p', String(goals.protein));
    db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'goal_c', String(goals.carbs));
    db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'goal_f', String(goals.fat));
  });
}

export function getMealsByDate(dateKey: string): Meal[] {
  return db.getAllSync<Meal>(
    `SELECT id, date_key, slot, name, calories, protein, carbs, fat
     FROM meals
     WHERE date_key = ?
     ORDER BY id DESC`,
    dateKey
  );
}

export function addMeal(input: {
  date_key: string;
  slot: MealSlot;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}): void {
  db.runSync(
    `INSERT INTO meals (date_key, slot, name, calories, protein, carbs, fat, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    input.date_key,
    input.slot,
    input.name.trim(),
    Math.round(input.calories),
    input.protein,
    input.carbs,
    input.fat,
    new Date().toISOString()
  );
}

export function deleteMeal(id: number): void {
  db.runSync('DELETE FROM meals WHERE id = ?', id);
}

export function getMealTemplates(): MealTemplate[] {
  return db.getAllSync<MealTemplate>(
    'SELECT id, name, slot, calories, protein, carbs, fat FROM meal_templates ORDER BY name ASC'
  );
}

export function addMealTemplate(input: Omit<MealTemplate, 'id'>): void {
  db.runSync(
    `INSERT INTO meal_templates (name, slot, calories, protein, carbs, fat)
     VALUES (?, ?, ?, ?, ?, ?)`,
    input.name.trim(),
    input.slot,
    Math.round(input.calories),
    input.protein,
    input.carbs,
    input.fat
  );
}

export function deleteMealTemplate(id: number): void {
  db.runSync('DELETE FROM meal_templates WHERE id = ?', id);
}

// ---------- Foco ----------

export function getFocusSessions(limit = 30): FocusSession[] {
  return db.getAllSync<FocusSession>(
    `SELECT id, date_key, label, duration_min, finished_at
     FROM focus_sessions
     ORDER BY finished_at DESC
     LIMIT ?`,
    limit
  );
}

export function addFocusSession(dateKey: string, label: string, durationMin: number): void {
  db.runSync(
    `INSERT INTO focus_sessions (date_key, label, duration_min, finished_at)
     VALUES (?, ?, ?, ?)`,
    dateKey,
    label.trim() || 'Sesión de foco',
    Math.max(1, Math.round(durationMin)),
    new Date().toISOString()
  );
}

export function deleteFocusSession(id: number): void {
  db.runSync('DELETE FROM focus_sessions WHERE id = ?', id);
}

// ---------- Agenda ----------

export function getTasksByDate(dateKey: string): Task[] {
  return db.getAllSync<Task>(
    `SELECT id, date_key, title, due_time, priority, done
     FROM tasks
     WHERE date_key = ?
     ORDER BY done ASC,
              CASE WHEN due_time IS NULL THEN 1 ELSE 0 END ASC,
              due_time ASC,
              CASE priority WHEN 'Alta' THEN 0 WHEN 'Media' THEN 1 ELSE 2 END ASC,
              id DESC`,
    dateKey
  );
}

export function getPendingCountsByDates(dateKeys: string[]): Record<string, number> {
  if (dateKeys.length === 0) return {};
  const placeholders = dateKeys.map(() => '?').join(',');
  const rows = db.getAllSync<{ date_key: string; c: number }>(
    `SELECT date_key, COUNT(*) AS c
     FROM tasks
     WHERE done = 0 AND date_key IN (${placeholders})
     GROUP BY date_key`,
    ...dateKeys
  );
  const map: Record<string, number> = {};
  rows.forEach((r) => {
    map[r.date_key] = r.c;
  });
  return map;
}

export function addTask(
  dateKey: string,
  title: string,
  dueTime: string,
  priority: TaskPriority
): void {
  db.runSync(
    `INSERT INTO tasks (date_key, title, due_time, priority, done, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`,
    dateKey,
    title.trim(),
    dueTime.trim() || null,
    priority,
    new Date().toISOString()
  );
}

export function toggleTask(id: number, currentDone: number): void {
  db.runSync('UPDATE tasks SET done = ? WHERE id = ?', currentDone ? 0 : 1, id);
}

export function deleteTask(id: number): void {
  db.runSync('DELETE FROM tasks WHERE id = ?', id);
}