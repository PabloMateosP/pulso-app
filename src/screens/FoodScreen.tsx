import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  addMeal,
  addMealTemplate,
  deleteMeal,
  deleteMealTemplate,
  getMacroGoals,
  getMealsByDate,
  getMealTemplates,
  saveMacroGoals,
} from '../db';
import { colors } from '../theme';
import { MacroGoals, Meal, MealSlot, MealTemplate } from '../types';
import { formatShortDate, getLocalDateKey, parseDecimal, shiftDateKey } from '../utils';

const SLOTS: MealSlot[] = ['Desayuno', 'Comida', 'Cena', 'Snack'];

export function FoodScreen() {
  const [dateKey, setDateKey] = useState(getLocalDateKey());
  const [meals, setMeals] = useState<Meal[]>([]);
  const [templates, setTemplates] = useState<MealTemplate[]>([]);
  const [goals, setGoals] = useState<MacroGoals>({ calories: 2800, protein: 160, carbs: 340, fat: 85 });

  const [addVisible, setAddVisible] = useState(false);
  const [addMode, setAddMode] = useState<'new' | 'tpl'>('new');
  const [name, setName] = useState('');
  const [slot, setSlot] = useState<MealSlot>('Comida');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [saveAsTpl, setSaveAsTpl] = useState(false);

  const [goalsVisible, setGoalsVisible] = useState(false);
  const [gKcal, setGKcal] = useState('');
  const [gP, setGP] = useState('');
  const [gC, setGC] = useState('');
  const [gF, setGF] = useState('');

  const refresh = (dk = dateKey) => {
    setMeals(getMealsByDate(dk));
    setTemplates(getMealTemplates());
    setGoals(getMacroGoals());
  };

  useEffect(() => {
    refresh(dateKey);
  }, [dateKey]);

  const totals = useMemo(() => {
    return meals.reduce(
      (acc, m) => ({
        calories: acc.calories + m.calories,
        protein: acc.protein + m.protein,
        carbs: acc.carbs + m.carbs,
        fat: acc.fat + m.fat,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [meals]);

  const openAdd = () => {
    setName('');
    setKcal('');
    setProtein('');
    setCarbs('');
    setFat('');
    setSaveAsTpl(false);
    setAddMode('new');
    setAddVisible(true);
  };

  const handleAddMeal = () => {
    if (!name.trim()) {
      Alert.alert('Falta nombre', 'Escribe qué has comido.');
      return;
    }
    const p = parseDecimal(protein);
    const c = parseDecimal(carbs);
    const f = parseDecimal(fat);
    const cal = parseDecimal(kcal) || Math.round(p * 4 + c * 4 + f * 9);

    addMeal({ date_key: dateKey, slot, name, calories: cal, protein: p, carbs: c, fat: f });
    if (saveAsTpl) {
      addMealTemplate({ name, slot, calories: cal, protein: p, carbs: c, fat: f });
    }
    setAddVisible(false);
    refresh();
  };

  const handleAddFromTemplate = (t: MealTemplate) => {
    addMeal({
      date_key: dateKey,
      slot: t.slot,
      name: t.name,
      calories: t.calories,
      protein: t.protein,
      carbs: t.carbs,
      fat: t.fat,
    });
    setAddVisible(false);
    refresh();
  };

  const openGoals = () => {
    setGKcal(String(goals.calories));
    setGP(String(goals.protein));
    setGC(String(goals.carbs));
    setGF(String(goals.fat));
    setGoalsVisible(true);
  };

  const handleSaveGoals = () => {
    saveMacroGoals({
      calories: Math.max(800, Math.round(parseDecimal(gKcal) || goals.calories)),
      protein: Math.max(30, Math.round(parseDecimal(gP) || goals.protein)),
      carbs: Math.max(0, Math.round(parseDecimal(gC) || goals.carbs)),
      fat: Math.max(15, Math.round(parseDecimal(gF) || goals.fat)),
    });
    setGoalsVisible(false);
    refresh();
  };

  const pct = (val: number, max: number) => `${Math.min(100, Math.round((val / Math.max(1, max)) * 100))}%`;

  return (
    <View style={styles.root}>
      <View style={styles.topHeader}>
        <Text style={styles.screenTitle}>Comida</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable style={styles.iconPill} onPress={openGoals}>
            <Ionicons name="options-outline" size={19} color={colors.text} />
          </Pressable>
          <Pressable style={styles.primaryPill} onPress={openAdd}>
            <Ionicons name="add" size={18} color="#fff" />
            <Text style={styles.primaryPillText}>Añadir</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.dateBar}>
        <Pressable onPress={() => setDateKey(shiftDateKey(dateKey, -1))} style={styles.dateArrow}>
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={styles.dateText}>{formatShortDate(dateKey)}</Text>
        <Pressable onPress={() => setDateKey(shiftDateKey(dateKey, 1))} style={styles.dateArrow}>
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.summaryCard}>
          <View style={styles.kcalHeader}>
            <Text style={styles.kcalBig}>{Math.round(totals.calories)}</Text>
            <Text style={styles.kcalGoal}>/ {goals.calories} kcal</Text>
          </View>
          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                {
                  width: pct(totals.calories, goals.calories) as `${number}%`,
                  backgroundColor: totals.calories > goals.calories ? colors.warning : colors.primary,
                },
              ]}
            />
          </View>

          <View style={styles.macroRow}>
            {[
              { label: 'Proteína', val: totals.protein, goal: goals.protein, col: colors.success },
              { label: 'Carbos', val: totals.carbs, goal: goals.carbs, col: colors.primary },
              { label: 'Grasas', val: totals.fat, goal: goals.fat, col: colors.warning },
            ].map((m) => (
              <View key={m.label} style={{ flex: 1, gap: 4 }}>
                <Text style={styles.macroLabel}>{m.label}</Text>
                <Text style={styles.macroVal}>
                  {Math.round(m.val)}/{m.goal} g
                </Text>
                <View style={styles.miniTrack}>
                  <View
                    style={[
                      styles.miniFill,
                      { width: pct(m.val, m.goal) as `${number}%`, backgroundColor: m.col },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>

        {SLOTS.map((s) => {
          const items = meals.filter((m) => m.slot === s);
          if (items.length === 0) return null;
          const slotKcal = items.reduce((a, b) => a + b.calories, 0);
          return (
            <View key={s} style={styles.slotGroup}>
              <View style={styles.slotHeader}>
                <Text style={styles.slotTitle}>{s}</Text>
                <Text style={styles.slotKcal}>{slotKcal} kcal</Text>
              </View>
              {items.map((m) => (
                <View key={m.id} style={styles.mealCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.mealName}>{m.name}</Text>
                    <Text style={styles.mealMacros}>
                      {m.calories} kcal · P {Math.round(m.protein)}g · C {Math.round(m.carbs)}g · G {Math.round(m.fat)}g
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      deleteMeal(m.id);
                      refresh();
                    }}
                    hitSlop={8}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.textDim} />
                  </Pressable>
                </View>
              ))}
            </View>
          );
        })}

        {meals.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="restaurant-outline" size={32} color={colors.textDim} />
            <Text style={styles.emptyText}>Sin comidas registradas este día.</Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Modal: Añadir comida o usar plantilla */}
      <Modal visible={addVisible} animationType="slide" onRequestClose={() => setAddVisible(false)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Registrar comida</Text>
            <Pressable onPress={() => setAddVisible(false)}>
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </View>

          <View style={styles.segment}>
            <Pressable
              style={[styles.segBtn, addMode === 'new' && styles.segBtnActive]}
              onPress={() => setAddMode('new')}
            >
              <Text style={[styles.segText, addMode === 'new' && styles.segTextActive]}>Nueva</Text>
            </Pressable>
            <Pressable
              style={[styles.segBtn, addMode === 'tpl' && styles.segBtnActive]}
              onPress={() => setAddMode('tpl')}
            >
              <Text style={[styles.segText, addMode === 'tpl' && styles.segTextActive]}>
                Plantillas ({templates.length})
              </Text>
            </Pressable>
          </View>

          {addMode === 'new' ? (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {SLOTS.map((s) => (
                  <Pressable
                    key={s}
                    style={[styles.chip, slot === s && styles.chipActive]}
                    onPress={() => setSlot(s)}
                  >
                    <Text style={[styles.chipText, slot === s && { color: '#fff' }]}>{s}</Text>
                  </Pressable>
                ))}
              </View>

              <TextInput
                style={styles.input}
                placeholder="Ej. Pechuga de pollo con arroz"
                placeholderTextColor={colors.textDim}
                value={name}
                onChangeText={setName}
              />

              <TextInput
                style={styles.input}
                keyboardType="decimal-pad"
                placeholder="Calorías (vacío = se calcula desde macros)"
                placeholderTextColor={colors.textDim}
                value={kcal}
                onChangeText={setKcal}
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  keyboardType="decimal-pad"
                  placeholder="Prot (g)"
                  placeholderTextColor={colors.textDim}
                  value={protein}
                  onChangeText={setProtein}
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  keyboardType="decimal-pad"
                  placeholder="Carb (g)"
                  placeholderTextColor={colors.textDim}
                  value={carbs}
                  onChangeText={setCarbs}
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  keyboardType="decimal-pad"
                  placeholder="Grasa (g)"
                  placeholderTextColor={colors.textDim}
                  value={fat}
                  onChangeText={setFat}
                />
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Guardar también como plantilla rápida</Text>
                <Switch value={saveAsTpl} onValueChange={setSaveAsTpl} />
              </View>

              <Pressable style={styles.saveFullBtn} onPress={handleAddMeal}>
                <Text style={styles.saveFullBtnText}>Guardar comida</Text>
              </Pressable>
            </ScrollView>
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
              {templates.length === 0 ? (
                <Text style={styles.emptyText}>
                  Aún no tienes plantillas. Marca el interruptor al guardar una comida habitual.
                </Text>
              ) : (
                templates.map((t) => (
                  <Pressable key={t.id} style={styles.tplCard} onPress={() => handleAddFromTemplate(t)}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.mealName}>{t.name}</Text>
                      <Text style={styles.mealMacros}>
                        {t.slot} · {t.calories} kcal · P {Math.round(t.protein)}g · C {Math.round(t.carbs)}g · G {Math.round(t.fat)}g
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        deleteMealTemplate(t.id);
                        refresh();
                      }}
                      hitSlop={8}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </Pressable>
                  </Pressable>
                ))
              )}
            </ScrollView>
          )}
        </View>
      </Modal>

      {/* Modal: Objetivos diarios */}
      <Modal visible={goalsVisible} animationType="slide" onRequestClose={() => setGoalsVisible(false)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Objetivos diarios</Text>
            <Pressable onPress={() => setGoalsVisible(false)}>
              <Ionicons name="close" size={26} color={colors.text} />
            </Pressable>
          </View>
          <View style={{ padding: 16, gap: 12 }}>
            <Text style={styles.label}>Calorías (kcal)</Text>
            <TextInput style={styles.input} keyboardType="number-pad" value={gKcal} onChangeText={setGKcal} />
            <Text style={styles.label}>Proteína (g)</Text>
            <TextInput style={styles.input} keyboardType="number-pad" value={gP} onChangeText={setGP} />
            <Text style={styles.label}>Carbohidratos (g)</Text>
            <TextInput style={styles.input} keyboardType="number-pad" value={gC} onChangeText={setGC} />
            <Text style={styles.label}>Grasas (g)</Text>
            <TextInput style={styles.input} keyboardType="number-pad" value={gF} onChangeText={setGF} />
            <Pressable style={styles.saveFullBtn} onPress={handleSaveGoals}>
              <Text style={styles.saveFullBtnText}>Guardar objetivos</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 6,
  },
  dateArrow: { padding: 8 },
  dateText: { color: colors.text, fontSize: 15, fontWeight: '700' },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 40, gap: 14 },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  kcalHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  kcalBig: { color: colors.text, fontSize: 32, fontWeight: '800' },
  kcalGoal: { color: colors.textMuted, fontSize: 15, fontWeight: '600' },
  barTrack: { height: 10, backgroundColor: colors.surfaceAlt, borderRadius: 999, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 999 },
  macroRow: { flexDirection: 'row', gap: 12 },
  macroLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  macroVal: { color: colors.text, fontSize: 13, fontWeight: '700' },
  miniTrack: { height: 6, backgroundColor: colors.surfaceAlt, borderRadius: 999, overflow: 'hidden' },
  miniFill: { height: 6, borderRadius: 999 },
  slotGroup: { gap: 8 },
  slotHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  slotTitle: { color: colors.textMuted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  slotKcal: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  mealCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mealName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  mealMacros: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 28,
  },
  emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  modalRoot: { flex: 1, backgroundColor: colors.bg, paddingTop: 18 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  modalTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    borderRadius: 12,
    padding: 4,
  },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  segBtnActive: { backgroundColor: colors.surfaceAlt },
  segText: { color: colors.textMuted, fontWeight: '600', fontSize: 13 },
  segTextActive: { color: colors.text },
  chip: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: colors.surface, alignItems: 'center' },
  chipActive: { backgroundColor: colors.primary },
  chipText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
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
  label: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  switchLabel: { color: colors.text, fontSize: 14 },
  saveFullBtn: {
    backgroundColor: colors.success,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  saveFullBtnText: { color: '#052e16', fontWeight: '800', fontSize: 15 },
  tplCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
});