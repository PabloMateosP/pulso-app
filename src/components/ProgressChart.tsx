import { useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { colors } from '../theme';

export interface ChartPoint {
  label: string;
  value: number;
  detail: string;
}

interface Props {
  points: ChartPoint[];
  unit: string;
  accentColor?: string;
}

export function ProgressChart({ points, unit, accentColor = colors.primary }: Props) {
  const [width, setWidth] = useState(320);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const height = 180;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 26;

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 100) setWidth(w);
  };

  if (points.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Sin datos suficientes para graficar todavía.</Text>
      </View>
    );
  }

  const activeIdx = selectedIdx !== null && selectedIdx < points.length ? selectedIdx : points.length - 1;
  const activePoint = points[activeIdx];

  const vals = points.map((p) => p.value);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const span = rawMax - rawMin || Math.max(1, rawMax * 0.1);
  const minV = Math.max(0, rawMin - span * 0.15);
  const maxV = rawMax + span * 0.15;

  const plotW = Math.max(1, width - padLeft - padRight);
  const plotH = Math.max(1, height - padTop - padBottom);

  const getX = (i: number) =>
    points.length === 1 ? padLeft + plotW / 2 : padLeft + (i / (points.length - 1)) * plotW;
  const getY = (v: number) => padTop + (1 - (v - minV) / (maxV - minV || 1)) * plotH;

  const polyStr = points.map((p, i) => `${getX(i)},${getY(p.value)}`).join(' ');
  const midV = (minV + maxV) / 2;

  return (
    <View style={styles.card} onLayout={onLayout}>
      <View style={styles.selectedRow}>
        <Text style={[styles.selectedValue, { color: accentColor }]}>
          {Number.isInteger(activePoint.value) ? activePoint.value : activePoint.value.toFixed(1)} {unit}
        </Text>
        <Text style={styles.selectedDetail}>{activePoint.detail}</Text>
      </View>

      <Svg width={width - 24} height={height}>
        {[maxV, midV, minV].map((val, idx) => {
          const y = getY(val);
          return (
            <Line
              key={`grid-${idx}`}
              x1={padLeft}
              y1={y}
              x2={width - 24 - padRight}
              y2={y}
              stroke={colors.border}
              strokeWidth={1}
              strokeDasharray="3,3"
            />
          );
        })}

        {[maxV, midV, minV].map((val, idx) => (
          <SvgText
            key={`yl-${idx}`}
            x={padLeft - 6}
            y={getY(val) + 4}
            fontSize={10}
            fill={colors.textDim}
            textAnchor="end"
          >
            {Math.round(val)}
          </SvgText>
        ))}

        {points.length > 1 ? (
          <Polyline
            points={polyStr}
            fill="none"
            stroke={accentColor}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}

        {points.map((p, i) => {
          const cx = getX(i);
          const cy = getY(p.value);
          const isSel = i === activeIdx;
          return (
            <Circle
              key={`pt-${i}`}
              cx={cx}
              cy={cy}
              r={isSel ? 6 : 4}
              fill={isSel ? accentColor : colors.surface}
              stroke={accentColor}
              strokeWidth={2}
              onPress={() => setSelectedIdx(i)}
            />
          );
        })}

        <SvgText x={getX(0)} y={height - 6} fontSize={10} fill={colors.textDim} textAnchor="start">
          {points[0].label}
        </SvgText>
        {points.length > 1 ? (
          <SvgText
            x={getX(points.length - 1)}
            y={height - 6}
            fontSize={10}
            fill={colors.textDim}
            textAnchor="end"
          >
            {points[points.length - 1].label}
          </SvgText>
        ) : null}
      </Svg>

      {points.length > 1 ? (
        <View style={styles.hintRow}>
          <Pressable onPress={() => setSelectedIdx(Math.max(0, activeIdx - 1))} style={styles.navChip}>
            <Text style={styles.navChipText}>← Anterior</Text>
          </Pressable>
          <Text style={styles.hintText}>
            {activeIdx + 1}/{points.length}
          </Text>
          <Pressable
            onPress={() => setSelectedIdx(Math.min(points.length - 1, activeIdx + 1))}
            style={styles.navChip}
          >
            <Text style={styles.navChipText}>Siguiente →</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selectedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 4,
  },
  selectedValue: { fontSize: 20, fontWeight: '800' },
  selectedDetail: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  emptyBox: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyText: { color: colors.textMuted, fontSize: 13 },
  hintRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  navChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 6,
  },
  navChipText: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  hintText: { color: colors.textDim, fontSize: 11 },
});