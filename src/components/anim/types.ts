export interface SceneProps {
  /** Scene-specific highlight: e.g. "weak-group", "hot", "hall", "gear-wear". */
  fault?: string;
  label: string;
  /** Start with the control strip collapsed. */
  compact?: boolean;
}
