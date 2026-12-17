import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addTask, deleteTask, getPendingCountsByDates, getTasksByDate, toggleTask } from '../db';
import { colors } from '../theme';
import { Task, TaskPriority } from '../types';
import { formatShortDate, getDayLabel, getLocalDateKey, shiftDateKey } from '../utils';

const PRIORITIES: TaskPriority[] = ['Baja', 'Media', 'Alta'];
const PRIO_COLOR: Record<TaskPriority, string> = {
  Baja: colors.textMuted,
  Media: colors.warning,
  Alta: colors.danger,
};

export function AgendaScreen() {
  const today = getLocalDateKey();
  const [selectedDate, setSelectedDate] = useState(today);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [pendingMap, setPendingMap] = useState<Record<string, number>>({});

  const [title, setTitle] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Media');

  const weekKeys = useMemo(
    () => Array.from({ length: 7 }, (_, idx) => shiftDateKey(today, idx - 1)),
    [today]
  );

  const refresh = (dk = selectedDate) => {
    setTasks(getTasksByDate(dk));
    setPendingMap(getPendingCountsByDates(weekKeys));
  };

  useEffect(() => {
    refresh(selectedDate);
  }, [selectedDate]);

  const handleAdd = () => {
    if (!title.trim()) return;
    addTask(selectedDate, title, dueTime, priority);
    setTitle('');
    setDueTime('');
    refresh();
  };

  const pending = tasks.filter((t) => t.done === 0);
  const completed = tasks.filter((t) => t.done === 1);

  return (
    <View style={styles.root}>
      <View style={styles.topHeader}>
        <Text style={styles.screenTitle}>Agenda</Text>
        <Text style={styles.dateBadge}>{formatShortDate(selectedDate)}</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ maxHeight: 74 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 8 }}
      >
        {weekKeys.map((dk) => {
          const info = getDayLabel(dk);
          const active = dk === selectedDate;
          const count = pendingMap[dk] ?? 0;
          return (
            <Pressable
              key={dk}
              style={[styles.dayCard, active && styles.dayCardActive]}
              onPress={() => setSelectedDate(dk)}
            >
              <Text style={[styles.dayShort, active && { color: '#fff' }]}>{info.short}</Text>
              <Text style={[styles.dayNum, active && { color: '#fff' }]}>{info.num}</Text>
              <View style={[styles.dot, { opacity: count > 0 ? 1 : 0, backgroundColor: active ? '#fff' : colors.primary }]} />
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.form}>
        <TextInput
          style={styles.input}
          placeholder="Nueva tarea..."
          placeholderTextColor={colors.textDim}
          value={title}
          onChangeText={setTitle}
          onSubmitEditing={handleAdd}
        />
        <View style={styles.formRow}>
          <TextInput
            style={[styles.input, { width: 88, textAlign: 'center' }]}
            placeholder="11:30"
            placeholderTextColor={colors.textDim}
            value={dueTime}
            onChangeText={setDueTime}
          />
          <View style={styles.prioGroup}>
            {PRIORITIES.map((p) => (
              <Pressable
                key={p}
                style={[styles.prioBtn, priority === p && { backgroundColor: colors.surfaceAlt }]}
                onPress={() => setPriority(p)}
              >
                <Text style={[styles.prioText, { color: priority === p ? PRIO_COLOR[p] : colors.textDim }]}>
                  {p}
                </Text>
              </Pressable>
            ))}
          </View>
          <Pressable style={styles.addBtn} onPress={handleAdd}>
            <Ionicons name="add" size={22} color="#052e16" />
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {pending.length === 0 && completed.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="calendar-outline" size={32} color={colors.textDim} />
            <Text style={styles.emptyText}>Día despejado. Añade una tarea arriba si lo necesitas.</Text>
          </View>
        ) : null}

        {pending.length > 0 ? (
          <View style={styles.group}>
            <Text style={styles.sectionTitle}>Pendientes ({pending.length})</Text>
            {pending.map((t) => (
              <Pressable
                key={t.id}
                style={styles.taskCard}
                onPress={() => {
                  toggleTask(t.id, t.done);
                  refresh();
                }}
              >
                <Ionicons name="ellipse-outline" size={22} color={PRIO_COLOR[t.priority]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.taskTitle}>{t.title}</Text>
                  <Text style={styles.taskMeta}>
                    {t.due_time ? `${t.due_time} · ` : ''}Prioridad {t.priority}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    deleteTask(t.id);
                    refresh();
                  }}
                  hitSlop={8}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.textDim} />
                </Pressable>
              </Pressable>
            ))}
          </View>
        ) : null}

        {completed.length > 0 ? (
          <View style={styles.group}>
            <Text style={styles.sectionTitle}>Completadas ({completed.length})</Text>
            {completed.map((t) => (
              <Pressable
                key={t.id}
                style={[styles.taskCard, { opacity: 0.55 }]}
                onPress={() => {
                  toggleTask(t.id, t.done);
                  refresh();
                }}
              >
                <Ionicons name="checkmark-circle" size={22} color={colors.success} />
                <Text style={[styles.taskTitle, { flex: 1, textDecorationLine: 'line-through' }]}>
                  {t.title}
                </Text>
                <Pressable
                  onPress={() => {
                    deleteTask(t.id);
                    refresh();
                  }}
                  hitSlop={8}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.textDim} />
                </Pressable>
              </Pressable>
            ))}
          </View>
        ) : null}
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
  dateBadge: { color: colors.primary, fontSize: 14, fontWeight: '700' },
  dayCard: {
    width: 52,
    height: 62,
    backgroundColor: colors.surface,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dayCardActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayShort: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  dayNum: { color: colors.text, fontSize: 17, fontWeight: '800' },
  dot: { width: 5, height: 5, borderRadius: 3 },
  form: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  formRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  prioGroup: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.border,
  },
  prioBtn: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 7 },
  prioText: { fontSize: 11, fontWeight: '700' },
  addBtn: {
    width: 44,
    height: 42,
    borderRadius: 10,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 40, gap: 16 },
  group: { gap: 8 },
  sectionTitle: { color: colors.textMuted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
  },
  taskTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  taskMeta: { color: colors.textDim, fontSize: 11, marginTop: 2 },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 28,
  },
  emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
});