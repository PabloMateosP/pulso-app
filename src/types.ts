export type TabKey = 'workout' | 'food' | 'focus' | 'agenda';

export type SetType = 'W' | 'N' | 'T' | 'F';

export type EffortMode = 'RIR' | 'RPE';

export type SupersetGroup = 'A' | 'B' | 'C' | 'D';

export type RestSoundId = 'pitido' | 'campana' | 'pulso' | 'sistema' | 'silencio';

export type RestVibrationId = 'doble' | 'corto' | 'largo' | 'apagada';

export interface WorkoutPrefs {
  effortMode: EffortMode;
  restSound: RestSoundId;
  restVibration: RestVibrationId;
  restNotifications: boolean;
}

export interface Exercise {
  id: number;
  name: string;
  muscle_group: string;
}

export interface RoutineSet {
  id: number;
  routine_exercise_id: number;
  set_order: number;
  set_type: SetType;
  target_weight: number | null;
  target_reps: string | null;
  target_effort: number | null;
  rest_seconds: number;
  notes: string | null;
}

export interface RoutineSetInput {
  set_type: SetType;
  target_weight: number | null;
  target_reps: string | null;
  target_effort: number | null;
  rest_seconds: number;
  notes: string | null;
}

export interface RoutineExercise {
  id: number;
  routine_id: number;
  exercise_id: number;
  exercise_name: string;
  muscle_group: string;
  default_sets: number;
  rest_seconds: number;
  position: number;
  notes: string | null;
  superset_group: SupersetGroup | null;
  sets: RoutineSet[];
}

export interface Routine {
  id: number;
  name: string;
  notes: string | null;
  exercises: RoutineExercise[];
}

export interface RoutineExerciseInput {
  exercise_id: number;
  notes: string | null;
  superset_group: SupersetGroup | null;
  sets: RoutineSetInput[];
}

export interface PrevSet {
  set_type: SetType;
  weight_kg: number;
  reps: number;
  effort: number | null;
  effort_type: EffortMode | null;
  notes: string | null;
}

export interface WorkoutSessionSummary {
  id: number;
  routine_name: string;
  notes: string | null;
  started_at: string;
  finished_at: string;
  duration_sec: number;
  total_volume: number;
  set_count: number;
}

export interface WorkoutSetDetail {
  id: number;
  exercise_id: number;
  exercise_name: string;
  set_type: SetType;
  weight_kg: number;
  reps: number;
  set_order: number;
  effort: number | null;
  effort_type: EffortMode | null;
  notes: string | null;
  superset_group: SupersetGroup | null;
  target_reps: string | null;
  rest_seconds: number | null;
}

export interface WorkoutExerciseNote {
  exercise_id: number;
  notes: string;
}

export interface ExerciseHistorySession {
  session_id: number;
  routine_name: string;
  finished_at: string;
  exercise_notes: string | null;
  max_weight: number;
  best_e1rm: number;
  total_volume: number;
  sets: WorkoutSetDetail[];
}

export interface ExerciseStats {
  totalSessions: number;
  bestWeight: number;
  bestE1rm: number;
  bestSetVolume: number;
}

export interface SaveWorkoutResult {
  sessionId: number;
  totalVolume: number;
  weightPRs: string[];
  e1rmPRs: string[];
  volumePRs: string[];
}

export type MealSlot = 'Desayuno' | 'Comida' | 'Cena' | 'Snack';

export interface Meal {
  id: number;
  date_key: string;
  slot: MealSlot;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MealTemplate {
  id: number;
  name: string;
  slot: MealSlot;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MacroGoals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface FocusSession {
  id: number;
  date_key: string;
  label: string;
  duration_min: number;
  finished_at: string;
}

export type TaskPriority = 'Baja' | 'Media' | 'Alta';

export interface Task {
  id: number;
  date_key: string;
  title: string;
  due_time: string | null;
  priority: TaskPriority;
  done: number;
}