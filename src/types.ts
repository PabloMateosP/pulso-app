export type TabKey = 'workout' | 'food' | 'focus' | 'agenda';

export type SetType = 'W' | 'N' | 'T' | 'F';

export interface Exercise {
  id: number;
  name: string;
  muscle_group: string;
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
}

export interface Routine {
  id: number;
  name: string;
  notes: string | null;
  exercises: RoutineExercise[];
}

export interface RoutineExerciseInput {
  exercise_id: number;
  default_sets: number;
  rest_seconds: number;
}

export interface PrevSet {
  set_type: SetType;
  weight_kg: number;
  reps: number;
}

export interface WorkoutSessionSummary {
  id: number;
  routine_name: string;
  started_at: string;
  finished_at: string;
  duration_sec: number;
  total_volume: number;
  set_count: number;
}

export interface WorkoutSetDetail {
  id: number;
  exercise_name: string;
  set_type: SetType;
  weight_kg: number;
  reps: number;
  set_order: number;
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