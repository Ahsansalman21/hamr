import type { AgentState } from '../simulation/agents';

export function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const stateTone = (s: AgentState): 'idle' | 'good' | 'warn' | 'bad' | 'active' => {
  if (s === 'Evacuated') return 'good';
  if (s === 'Assistance required') return 'bad';
  if (s === 'Rerouting' || s === 'Taking protective action') return 'warn';
  return s === 'Idle' ? 'idle' : 'active';
};
