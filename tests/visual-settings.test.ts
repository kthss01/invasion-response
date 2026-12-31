// 화면 연출 설정 (결정 52 공용 규칙): 저장값 정리와 배율
import { describe, expect, it } from 'vitest';
import { DEFAULT_VISUAL, fxScale, normalizeVisual, setVisualSettings, shakeScale } from '../src/presentation/visualSettings';

describe('화면 연출 설정', () => {
  it('모르는 저장값은 기본값으로 바꾼다', () => {
    expect(normalizeVisual(null)).toEqual(DEFAULT_VISUAL);
    expect(normalizeVisual({ fx: 'ultra', shake: 'low', reduceMotion: 'yes' })).toEqual({ fx: 'normal', shake: 'low', reduceMotion: false, autoQuality: true });
  });
  it('흔들림 끔·움직임 줄이기는 흔들림 0, 이펙트는 낮음 이하', () => {
    setVisualSettings({ fx: 'high', shake: 'normal', reduceMotion: false });
    expect(fxScale()).toBeGreaterThan(1);
    expect(shakeScale()).toBe(1);
    setVisualSettings({ shake: 'off' });
    expect(shakeScale()).toBe(0);
    setVisualSettings({ shake: 'normal', reduceMotion: true });
    expect(shakeScale()).toBe(0);
    expect(fxScale()).toBe(0.5);
    setVisualSettings(DEFAULT_VISUAL);
  });
});
