import { describe, expect, it } from 'vitest';
import {
  createBurstRegistry, createCompletionParticles, particlePose, visibleBursts, type BurstUniforms,
} from './completion-particles';

const request = (operationId: number) => ({
  x: 32, y: 260, durationMs: 1250, variant: 'task' as const, profile: 'maximal' as const,
  color: '#137', secondaryColor: '#173', operationId,
});

describe('native particle commands', () => {
  it('ships only numeric paint data and filters Undo on UI before React cleanup', () => {
    let active: BurstUniforms[] = [];
    const registry = createBurstRegistry(next => { active = next; });
    const cancel = registry.launch(request(23));
    registry.launch(request(42));
    registry.launch({ ...request(23), x: .5, y: .5, variant: 'list', durationMs: 2100 });
    const values = visibleBursts(active, []);
    expect(values).toHaveLength(3 * 8);
    expect(values.slice(0, 6)).toEqual([1, 32, 260, 1250, 0, 1]);
    expect(values.slice(16, 22)).toEqual([3, .5, .5, 2100, 1, 1]);
    expect(values.every(Number.isFinite)).toBe(true);
    expect(visibleBursts(active, [23])).toEqual(values.slice(8, 16));
    cancel();
    expect(visibleBursts(active, [])).toEqual(values.slice(8));
    registry.clear();
    expect(visibleBursts(active, [])).toEqual([]);
  });

  it('bounds the queue and ignores stale unmounts after replacement or a scope change', () => {
    let active: BurstUniforms[] = [];
    const registry = createBurstRegistry(next => { active = next; });
    const stale = registry.launch(request(1));
    for (let i = 2; i <= 12; i++) registry.launch(request(i));
    stale();
    expect(active.map(item => item.operationId)).toEqual([7, 8, 9, 10, 11, 12]);
    const older = registry.launch(request(13));
    registry.clear();
    registry.launch({ ...request(13), variant: 'checklist', profile: 'lively', durationMs: 430 });
    older();
    expect(visibleBursts(active, []).slice(0, 6)).toEqual([14, 32, 260, 430, 2, 0]);
  });
});

describe('small continuous particle fallback', () => {
  it('keeps checklist feedback compact and below the task blast', () => {
    const checklist = createCompletionParticles('checklist', 194, 'maximal');
    const parent = createCompletionParticles('task', 194, 'maximal');
    expect(checklist.length).toBeLessThan(parent.length / 3);
    expect(Math.max(...checklist.map(fragment => Math.abs(fragment.dx)))).toBeLessThan(30);
    expect(Math.max(...parent.map(fragment => Math.abs(fragment.dx)))).toBeGreaterThan(75);
  });

  it.each(['task', 'list'] as const)('keeps %s launches distinct, bounded and finite', variant => {
    for (const seed of [0, 1, 194, 712, -50, Number.NaN, Number.POSITIVE_INFINITY]) {
      const lively = createCompletionParticles(variant, seed, 'lively');
      const maximal = createCompletionParticles(variant, seed, 'maximal');
      expect(maximal.length).toBeGreaterThanOrEqual(lively.length * 1.5);
      expect(maximal.length).toBeLessThanOrEqual(16);
      expect(maximal).toEqual(createCompletionParticles(variant, seed, 'maximal'));
      for (const fragment of maximal) {
        expect(particlePose(fragment, 0).opacity).toBe(0);
        expect(particlePose(fragment, 1).opacity).toBe(0);
        const poses = Array.from({ length: 253 }, (_, i) => particlePose(fragment, i / 252));
        expect(poses.every(p => Object.values(p).every(Number.isFinite)
          && Math.abs(p.x) < 200 && Math.abs(p.y) < 500 && p.opacity >= 0 && p.opacity <= 1
          && p.squash > 0 && p.squash <= 1)).toBe(true);
      }
    }
  });

  it('solves continuously between nominal vsync timestamps and lets the impulse yield to gravity', () => {
    const blast = createCompletionParticles('list', 712, 'maximal');
    expect(blast).not.toEqual(createCompletionParticles('list', 713, 'maximal'));
    const piece = blast.find(p => p.dx > 40 && p.dy < -40)!;
    const at = (t: number) => particlePose(piece, t);
    expect(at(.36).x - at(.35).x).toBeGreaterThan(at(.37).x - at(.36).x);
    expect(at(.1).x - at(0).x).toBeGreaterThan(2 * (at(.8).x - at(.7).x));
    expect(at(.12).y).toBeLessThan(0);
    expect(at(.95).y).toBeGreaterThan(0);
    expect(at(.1).squash).not.toBeCloseTo(at(.2).squash);
  });
});
