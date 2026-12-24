/** The colours a challan label can have (the database's label_color list). */
export interface LabelColor { key: LabelKey; name: string; bg: string; fg: string }
export type LabelKey = 'blue' | 'green' | 'yellow' | 'orange' | 'red' | 'purple' | 'pink' | 'grey';

export const LABEL_COLORS: LabelColor[] = [
  { key: 'green', name: 'green', bg: '#216e4e', fg: '#baf3db' },
  { key: 'yellow', name: 'yellow', bg: '#7f5f01', fg: '#fff7d6' },
  { key: 'orange', name: 'orange', bg: '#a54800', fg: '#fff4e5' },
  { key: 'red', name: 'red', bg: '#ae2e24', fg: '#ffd5d2' },
  { key: 'purple', name: 'purple', bg: '#5e4db2', fg: '#dfd8fd' },
  { key: 'blue', name: 'blue', bg: '#0055cc', fg: '#cce0ff' },
  { key: 'pink', name: 'pink', bg: '#943d73', fg: '#ffdaf0' },
  { key: 'grey', name: 'grey', bg: '#596773', fg: '#dcdfe4' },
];

export const isLabelColor = (key: unknown): key is LabelKey => LABEL_COLORS.some((c) => c.key === key);
export const labelColor = (key: string | null | undefined): LabelColor => LABEL_COLORS.find((c) => c.key === key) ?? LABEL_COLORS[5];
