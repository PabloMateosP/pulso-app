import { ComponentProps, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { initDb } from './src/db';
import { AgendaScreen } from './src/screens/AgendaScreen';
import { FocusScreen } from './src/screens/FocusScreen';
import { FoodScreen } from './src/screens/FoodScreen';
import { WorkoutScreen } from './src/screens/WorkoutScreen';
import { colors } from './src/theme';
import { TabKey } from './src/types';

initDb();

type IconName = ComponentProps<typeof Ionicons>['name'];

const TABS: Array<{ key: TabKey; label: string; icon: IconName; iconActive: IconName }> = [
  { key: 'workout', label: 'Entreno', icon: 'barbell-outline', iconActive: 'barbell' },
  { key: 'food', label: 'Comida', icon: 'restaurant-outline', iconActive: 'restaurant' },
  { key: 'focus', label: 'Foco', icon: 'timer-outline', iconActive: 'timer' },
  { key: 'agenda', label: 'Agenda', icon: 'calendar-outline', iconActive: 'calendar' },
];

function AppShell() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<TabKey>('workout');
  const [workoutActive, setWorkoutActive] = useState(false);
  const [focusRunning, setFocusRunning] = useState(false);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />

      <View style={styles.content}>
        <View style={[styles.pane, tab !== 'workout' && styles.hidden]}>
          <WorkoutScreen onActiveChange={setWorkoutActive} />
        </View>
        <View style={[styles.pane, tab !== 'food' && styles.hidden]}>
          <FoodScreen />
        </View>
        <View style={[styles.pane, tab !== 'focus' && styles.hidden]}>
          <FocusScreen onRunningChange={setFocusRunning} />
        </View>
        <View style={[styles.pane, tab !== 'agenda' && styles.hidden]}>
          <AgendaScreen />
        </View>
      </View>

      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {TABS.map((t) => {
          const active = t.key === tab;
          const liveDot =
            (t.key === 'workout' && workoutActive && !active) ||
            (t.key === 'focus' && focusRunning && !active);
          return (
            <Pressable key={t.key} style={styles.tabItem} onPress={() => setTab(t.key)}>
              <View>
                <Ionicons
                  name={active ? t.iconActive : t.icon}
                  size={22}
                  color={active ? colors.primary : colors.textDim}
                />
                {liveDot ? <View style={styles.liveDot} /> : null}
              </View>
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppShell />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { flex: 1 },
  pane: { flex: 1 },
  hidden: { display: 'none' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 3 },
  tabLabel: { color: colors.textDim, fontSize: 11, fontWeight: '600' },
  tabLabelActive: { color: colors.primary },
  liveDot: {
    position: 'absolute',
    right: -3,
    top: -1,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.success,
  },
});