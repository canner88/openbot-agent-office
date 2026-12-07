// Debug hooks for automated visual checks (?debug=1). Production stays untouched unless the flag is set.
export const DEBUG_AO = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');

export interface DebugAgentFrame {
  id: string;
  place: string;
  status: string;
  seated: boolean;
  pose: string;
  arrived: boolean;
  body: { x: number; z: number; rot: number };
  spot: { x: number; z: number; rot: number };
}

export interface DebugPoseFrame {
  pelvisY: number;
  seatY: number;
  wrapperY: number;
  role: string;
  mode: string;
}

type DebugWindow = Window & {
  __aoAgents?: Record<string, DebugAgentFrame>;
  __aoPose?: Record<string, DebugPoseFrame>;
  __aoSeatY?: (x: number, z: number, from?: number) => { y: number; name: string }[];
  __aoScene?: unknown;
};

export const debugWindow = () => (typeof window === 'undefined' ? null : (window as DebugWindow));
