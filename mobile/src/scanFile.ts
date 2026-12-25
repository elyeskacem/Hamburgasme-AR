import { File, Paths } from 'expo-file-system';

import type { Point } from '../modules/lidar';

/** One marked point. Positions are in metres and only comparable within a scan. */
export type SavedPoint = {
  id: number;
  markedAt: string;
  position: { x: number; y: number; z: number };
  distanceFromPhone: number;
};

/** The straight line between two points of the same scan, in metres. */
export type SavedMeasurement = {
  id: number;
  measuredAt: string;
  fromPoint: number;
  toPoint: number;
  distance: number;
};

/** Everything marked between opening the app and closing it. */
export type Scan = {
  id: string;
  startedAt: string;
  points: SavedPoint[];
  measurements: SavedMeasurement[];
};

export type ScanData = {
  version: 1;
  unit: 'metre';
  scans: Scan[];
};

export const FILE_NAME = 'lidar-data.json';

const scanStartedAt = new Date().toISOString();

function dataFile() {
  return new File(Paths.document, FILE_NAME);
}

function isScanData(value: unknown): value is ScanData {
  const data = value as ScanData | null;
  return (
    data?.version === 1 &&
    Array.isArray(data.scans) &&
    data.scans.every((scan) => Array.isArray(scan?.points) && Array.isArray(scan?.measurements))
  );
}

function save(data: ScanData) {
  dataFile().writeSync(JSON.stringify(data, null, 2));
}

/** Reads the JSON file, and creates it when it does not exist. */
export function loadData(): ScanData {
  const file = dataFile();
  if (file.exists) {
    const text = file.textSync();
    try {
      const data: unknown = JSON.parse(text);
      if (isScanData(data)) return data;
    } catch {
      // Not JSON: handled below, like JSON with other contents.
    }
    // Never write over a file we cannot read: keep it under another name.
    file.rename(`lidar-data-damaged-${Date.now()}.json`);
  }
  const empty: ScanData = { version: 1, unit: 'metre', scans: [] };
  save(empty);
  return empty;
}

/** Adds a point, and its distance to `from` when there is one, to the file. */
export function savePoint(point: Point, from: SavedPoint | null) {
  const data = loadData();
  let scan = data.scans.find((item) => item.id === scanStartedAt);
  if (!scan) {
    scan = { id: scanStartedAt, startedAt: scanStartedAt, points: [], measurements: [] };
    data.scans.push(scan);
  }

  const now = new Date().toISOString();
  const { x, y, z } = point;
  const saved: SavedPoint = {
    // The file may have been deleted since `from` was saved, so count from both.
    id: Math.max(from?.id ?? 0, ...scan.points.map((item) => item.id)) + 1,
    markedAt: now,
    position: { x, y, z },
    distanceFromPhone: point.distance,
  };

  let measurement: SavedMeasurement | null = null;
  if (from) {
    if (!scan.points.some((item) => item.id === from.id)) scan.points.push(from);
    measurement = {
      id: scan.measurements.length + 1,
      measuredAt: now,
      fromPoint: from.id,
      toPoint: saved.id,
      distance: Math.hypot(from.position.x - x, from.position.y - y, from.position.z - z),
    };
    scan.measurements.push(measurement);
  }
  scan.points.push(saved);

  save(data);
  return { data, point: saved, measurement };
}

export function countSaved(data: ScanData) {
  return {
    points: data.scans.reduce((sum, scan) => sum + scan.points.length, 0),
    measurements: data.scans.reduce((sum, scan) => sum + scan.measurements.length, 0),
  };
}
