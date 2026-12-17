import * as SQLite from 'expo-sqlite';
import {
  Exercise,
  FocusSession,
  MacroGoals,
  Meal,
  MealSlot,
  MealTemplate,
  PrevSet,
  Routine,
  RoutineExercise,
  RoutineExerciseInput,
  SetType,
  Task,
  TaskPriority,
  WorkoutSessionSummary,
  WorkoutSetDetail,
} from './types';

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
      FOREIGN KEY (routine_id) REFERENCES routines(id) ON DELETE CASCADE,
      FOREIGN KEY (exercise_id) REFERENCES exercises(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workout_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      routine_id INTEGER,
      routine_name TEXT NOT NULL,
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

// ---------- Rutinas (sin límite) ----------

export function getRoutines(): Routine[] {
  const rows = db.getAllSync<{ id: number; name: string; notes: string | null }>(
    'SELECT id, name, notes FROM routines ORDER BY id DESC'
  );
  return rows.map((r) => ({
    ...r,
    exercises: db.getAllSync<RoutineExercise>(
      `SELECT re.id, re.routine_id, re.exercise_id, e.name AS exercise_name,
              e.muscle_group, re.default_sets, re.rest_seconds, re.position
       FROM routine_exercises re
       JOIN exercises e ON e.id = re.exercise_id
       WHERE re.routine_id = ?
       ORDER BY re.position ASC`,
      r.id
    ),
  }));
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
      db.runSync(
        `INSERT INTO routine_exercises (routine_id, exercise_id, default_sets, rest_seconds, position)
         VALUES (?, ?, ?, ?, ?)`,
        targetId,
        item.exercise_id,
        Math.max(1, item.default_sets),
        Math.max(15, item.rest_seconds),
        idx
      );
    });
  });
  return targetId;
}

export function deleteRoutine(id: number): void {
  db.runSync('DELETE FROM routines WHERE id = ?', id);
}

// ---------- Entrenos e historial ----------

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
    `SELECT set_type, weight_kg, reps
     FROM workout_sets
     WHERE session_id = ? AND exercise_id = ?
     ORDER BY set_order ASC`,
    latest.session_id,
    exerciseId
  );
}

export interface SaveWorkoutInput {
  routineId: number | null;
  routineName: string;
  startedAt: string;
  durationSec: number;
  exercises: Array<{
    exerciseId: number;
    exerciseName: string;
    sets: Array<{
      setType: SetType;
      weightKg: number;
      reps: number;
    }>;
  }>;
}

export function saveWorkoutSession(input: SaveWorkoutInput): {
  sessionId: number;
  totalVolume: number;
  prCount: number;
} {
  let sessionId = 0;
  let totalVolume = 0;
  let prCount = 0;
  const finishedAt = new Date().toISOString();

  db.withTransactionSync(() => {
    for (const ex of input.exercises) {
      const prevMax = db.getFirstSync<{ m: number | null }>(
        `SELECT MAX(weight_kg) AS m FROM workout_sets WHERE exercise_id = ? AND set_type != 'W'`,
        ex.exerciseId
      );
      const bestBefore = prevMax?.m ?? 0;
      let bestNow = 0;

      for (const s of ex.sets) {
        if (s.setType !== 'W') {
          totalVolume += s.weightKg * s.reps;
          if (s.weightKg > bestNow && s.reps > 0) bestNow = s.weightKg;
        }
      }
      if (bestBefore > 0 && bestNow > bestBefore) {
        prCount += 1;
      }
    }

    const res = db.runSync(
      `INSERT INTO workout_sessions (routine_id, routine_name, started_at, finished_at, duration_sec, total_volume)
       VALUES (?, ?, ?, ?, ?, ?)`,
      input.routineId,
      input.routineName.trim() || 'Entreno libre',
      input.startedAt,
      finishedAt,
      Math.max(1, Math.round(input.durationSec)),
      Math.round(totalVolume)
    );
    sessionId = res.lastInsertRowId;

    let order = 0;
    for (const ex of input.exercises) {
      for (const s of ex.sets) {
        order += 1;
        db.runSync(
          `INSERT INTO workout_sets (session_id, exercise_id, exercise_name, set_type, weight_kg, reps, set_order)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          sessionId,
          ex.exerciseId,
          ex.exerciseName,
          s.setType,
          s.weightKg,
          s.reps,
          order
        );
      }
    }
  });

  return { sessionId, totalVolume: Math.round(totalVolume), prCount };
}

export function getWorkoutHistory(limit = 30): WorkoutSessionSummary[] {
  return db.getAllSync<WorkoutSessionSummary>(
    `SELECT s.id, s.routine_name, s.started_at, s.finished_at, s.duration_sec, s.total_volume,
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
    `SELECT id, exercise_name, set_type, weight_kg, reps, set_order
     FROM workout_sets
     WHERE session_id = ?
     ORDER BY set_order ASC`,
    sessionId
  );
}

export function deleteWorkoutSession(sessionId: number): void {
  db.runSync('DELETE FROM workout_sessions WHERE id = ?', sessionId);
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