import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType, Ref } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

/** A position in the room and its distance from the phone, in metres. */
export type Point = { x: number; y: number; z: number; distance: number };

export type Reading = {
  /** Metres to the surface at the centre of the screen. Missing when unsure. */
  distance?: number;
  tracking: 'normal' | 'starting' | 'tooFast' | 'tooPlain';
};

export type Status = {
  state: 'running' | 'interrupted' | 'unsupported' | 'cameraDenied' | 'failed';
  message: string;
};

export type LidarViewRef = {
  markPoint: () => Promise<Point | null>;
  clearPoints: () => Promise<void>;
};

export type LidarViewProps = ViewProps & {
  ref?: Ref<LidarViewRef>;
  showMesh?: boolean;
  showHeatmap?: boolean;
  onReading?: (event: NativeSyntheticEvent<Reading>) => void;
  onStatus?: (event: NativeSyntheticEvent<Status>) => void;
};

// Missing in Expo Go, on Android and on the web.
const native = requireOptionalNativeModule<{ isSupported: () => boolean }>('Lidar');

export type Availability = 'ready' | 'noSensor' | 'notInThisApp';

export const availability: Availability = !native
  ? 'notInThisApp'
  : native.isSupported()
    ? 'ready'
    : 'noSensor';

export const LidarView: ComponentType<LidarViewProps> | null = native
  ? requireNativeView<LidarViewProps>('Lidar')
  : null;
