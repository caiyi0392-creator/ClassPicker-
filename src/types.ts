export interface Student {
  id: string;
  name: string;
  seatNumber: number;
}

export type WorkspaceView = 'picker' | 'grouping';

export type DrawMode = 'no-repeat' | 'allow-repeat';

export type SoundProfile = 'marimba' | 'arcade' | 'muted';

export type AnimationSpeed = 'normal' | 'fast';

export interface DrawRecord {
  id: string;
  studentId: string;
  studentName: string;
  seatNumber: number;
  drawnAt: string;
  order: number;
}

export type RemainderStrategy = 'last-smaller' | 'distribute-evenly';

export interface StudentGroup {
  id: string;
  index: number;
  title: string;
  colorKey: GroupColorKey;
  members: Student[];
}

export type GroupColorKey =
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'indigo'
  | 'teal'
  | 'orange'
  | 'cyan';
