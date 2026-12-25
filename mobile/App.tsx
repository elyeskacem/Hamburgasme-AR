import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import {
  availability,
  LidarView,
  type LidarViewRef,
  type Reading,
  type Status,
} from './modules/lidar';
import {
  countSaved,
  loadData,
  savePoint,
  type SavedMeasurement,
  type SavedPoint,
} from './src/scanFile';

const TRACKING_HINTS: Record<Reading['tracking'], string> = {
  normal: '',
  starting: 'Move the phone slowly to start',
  tooFast: 'Move more slowly',
  tooPlain: 'Point at something with more detail',
};

function formatDistance(metres: number) {
  return metres < 1 ? `${(metres * 100).toFixed(1)} cm` : `${metres.toFixed(2)} m`;
}

function openFile() {
  try {
    return { saved: countSaved(loadData()), error: '' };
  } catch {
    return { saved: null, error: 'The data file could not be opened.' };
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {availability === 'ready' && LidarView ? (
        <Scanner />
      ) : (
        <Notice
          title={availability === 'noSensor' ? 'No LiDAR sensor' : 'LiDAR is not in this app'}
          text={
            availability === 'noSensor'
              ? 'This test needs an iPhone Pro or an iPad Pro with LiDAR.'
              : 'Expo Go cannot read the LiDAR sensor. Install the app built by GitHub Actions.'
          }
        />
      )}
    </SafeAreaProvider>
  );
}

function Scanner() {
  const lidar = useRef<LidarViewRef>(null);
  const [reading, setReading] = useState<Reading>({ tracking: 'starting' });
  const [status, setStatus] = useState<Status | null>(null);
  const [showMesh, setShowMesh] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [firstPoint, setFirstPoint] = useState<SavedPoint | null>(null);
  const [measurement, setMeasurement] = useState<SavedMeasurement | null>(null);
  const [opened] = useState(openFile);
  const [saved, setSaved] = useState(opened.saved);
  const [message, setMessage] = useState(opened.error);

  if (!LidarView) return null;

  if (status?.state === 'cameraDenied') {
    return (
      <Notice
        title="Camera access is off"
        text="Turn on Camera for this app in Settings, then come back."
        action={{ label: 'Open Settings', onPress: () => Linking.openSettings() }}
      />
    );
  }

  // Only clears the screen. Saved points stay in the file.
  const clear = async () => {
    setFirstPoint(null);
    setMeasurement(null);
    setMessage('');
    await lidar.current?.clearPoints();
  };

  const mark = async () => {
    if (measurement) await clear();
    const point = await lidar.current?.markPoint();
    if (!point) {
      setMessage('No reliable distance here. Try another spot.');
      return;
    }
    try {
      const result = savePoint(point, measurement ? null : firstPoint);
      setSaved(countSaved(result.data));
      setFirstPoint(result.point);
      setMeasurement(result.measurement);
      setMessage('');
    } catch {
      await clear();
      setMessage('This point could not be saved.');
    }
  };

  const problem = status && status.state !== 'running' ? status.message : '';
  const hint =
    problem ||
    message ||
    TRACKING_HINTS[reading.tracking] ||
    (firstPoint && !measurement ? 'Aim at the second point and mark it' : '');

  return (
    <View style={styles.screen}>
      <LidarView
        ref={lidar}
        style={StyleSheet.absoluteFill}
        showMesh={showMesh}
        showHeatmap={showHeatmap}
        onReading={(event) => setReading(event.nativeEvent)}
        onStatus={(event) => setStatus(event.nativeEvent)}
      />

      <View style={styles.crosshair} pointerEvents="none">
        <View style={styles.crosshairRing}>
          <View style={styles.crosshairDot} />
        </View>
      </View>

      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <View style={styles.panel} pointerEvents="none">
          <Text style={styles.label}>Distance to the centre</Text>
          <Text style={styles.distance}>
            {reading.distance === undefined ? '—' : formatDistance(reading.distance)}
          </Text>
          {measurement && (
            <Text style={styles.measure}>
              Between the points: {formatDistance(measurement.distance)}
            </Text>
          )}
          {hint !== '' && <Text style={styles.hint}>{hint}</Text>}
          {saved && (
            <Text style={styles.label}>
              Saved: {saved.points} points, {saved.measurements} measurements
            </Text>
          )}
        </View>

        <View style={styles.buttons}>
          <Button label="Surfaces" active={showMesh} onPress={() => setShowMesh(!showMesh)} />
          <Button label="Heat map" active={showHeatmap} onPress={() => setShowHeatmap(!showHeatmap)} />
          <Button label="Mark" onPress={mark} />
          <Button label="Clear" disabled={!firstPoint} onPress={clear} />
        </View>
      </SafeAreaView>
    </View>
  );
}

type ButtonProps = {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

function Button({ label, active = false, disabled = false, onPress }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        active && styles.buttonActive,
        (pressed || disabled) && styles.buttonDim,
      ]}
    >
      <Text style={[styles.buttonText, active && styles.buttonTextActive]}>{label}</Text>
    </Pressable>
  );
}

type NoticeProps = {
  title: string;
  text: string;
  action?: { label: string; onPress: () => void };
};

function Notice({ title, text, action }: NoticeProps) {
  return (
    <SafeAreaView style={styles.notice}>
      <Text style={styles.noticeTitle}>{title}</Text>
      <Text style={styles.noticeText}>{text}</Text>
      {action && <Button label={action.label} onPress={action.onPress} />}
    </SafeAreaView>
  );
}

const ORANGE = '#ff9500';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  overlay: { flex: 1, justifyContent: 'space-between', padding: 16 },
  panel: {
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 20,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  label: { color: '#ddd', fontSize: 14 },
  distance: { color: '#fff', fontSize: 48, fontWeight: '700', fontVariant: ['tabular-nums'] },
  measure: { color: ORANGE, fontSize: 18, fontWeight: '600' },
  hint: { color: '#fff', fontSize: 15, marginTop: 4, textAlign: 'center' },
  crosshair: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  crosshairRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  crosshairDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: ORANGE },
  buttons: { flexDirection: 'row', gap: 8 },
  button: {
    flexGrow: 1,
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  buttonActive: { backgroundColor: '#fff' },
  buttonDim: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  buttonTextActive: { color: '#000' },
  notice: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 32,
    backgroundColor: '#111',
  },
  noticeTitle: { color: '#fff', fontSize: 24, fontWeight: '700', textAlign: 'center' },
  noticeText: { color: '#ddd', fontSize: 16, textAlign: 'center' },
});
