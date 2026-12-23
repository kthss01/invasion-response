// 프롤로그 (결정 69): 장면 데이터의 약속과 재생 계산.
import { describe, expect, it } from 'vitest';
import { isSoundId } from '../src/audio/sounds';
import { PROLOGUE_SCENES, STAGE_MARGIN } from '../src/presentation/prologue/scenes';
import { PAINTERS } from '../src/presentation/prologue/art';
import { cameraAt, layerAt, layerReach, nextIndex } from '../src/presentation/prologue/timeline';
import { createMockTitle } from '../src/presentation/title/preview';
import { titleMenu } from '../src/presentation/title/model';

const text = PROLOGUE_SCENES.flatMap((s) => s.text).join(' ');

describe('프롤로그 장면 데이터', () => {
  it('4~6장이고 한 장에 글 1~3줄, 한 줄은 화면 한 줄에 들어갈 길이다', () => {
    expect(PROLOGUE_SCENES.length).toBeGreaterThanOrEqual(4);
    expect(PROLOGUE_SCENES.length).toBeLessThanOrEqual(6);
    expect(new Set(PROLOGUE_SCENES.map((s) => s.id)).size).toBe(PROLOGUE_SCENES.length);
    for (const s of PROLOGUE_SCENES) {
      expect(s.text.length, s.id).toBeGreaterThanOrEqual(1);
      expect(s.text.length, s.id).toBeLessThanOrEqual(3);
      for (const line of s.text) expect(line.length, line).toBeLessThanOrEqual(48);
      expect(s.alt.length, s.id).toBeGreaterThan(5);
    }
  });

  it('뒤 챕터에서 밝혀지는 것과 지난 날짜를 미리 말하지 않는다', () => {
    expect(text).not.toMatch(/근원|주재체|둥지|연결체|지휘 신호|번식|거점/);
    expect(text).not.toMatch(/\d+\s*(일|개월|달|년)|며칠|몇 달|몇 주/);
  });

  it('층의 그림이 모두 있고, 만들어 두고 쓰지 않는 그림이 없다', () => {
    const used = PROLOGUE_SCENES.flatMap((s) => s.layers.map((l) => l.art));
    expect(new Set(used).size).toBe(used.length);
    expect(Object.keys(PAINTERS).sort()).toEqual([...used].sort());
  });

  it('카메라가 움직여도 층의 가장자리가 드러나지 않는다', () => {
    for (const s of PROLOGUE_SCENES) {
      expect(Math.min(s.camera.from.zoom, s.camera.to.zoom), s.id).toBeGreaterThanOrEqual(1);
      for (const l of s.layers) expect(layerReach(l, s), `${s.id}/${l.art}`).toBeLessThanOrEqual(STAGE_MARGIN);
    }
  });

  it('밝기 변화는 1초보다 빠르지 않고, 소리는 있는 효과음만 쓴다', () => {
    for (const s of PROLOGUE_SCENES) {
      for (const l of s.layers) if (l.pulse) expect(l.pulse.period, l.art).toBeGreaterThanOrEqual(1);
      for (const c of s.sounds ?? []) expect(isSoundId(c.id) && c.at < s.hold, `${s.id}/${c.id}`).toBe(true);
    }
  });
});

describe('프롤로그 재생 계산', () => {
  const s = PROLOGUE_SCENES[0];
  it('카메라는 from 에서 출발해 머무는 시간이 끝나면 to 에 멈춘다', () => {
    expect(cameraAt(s, 0)).toEqual(s.camera.from);
    expect(cameraAt(s, s.hold)).toEqual(s.camera.to);
    expect(cameraAt(s, s.hold * 5)).toEqual(s.camera.to);
  });

  it('움직임 줄이기면 시각과 상관없이 같은 그림이다', () => {
    for (const scene of PROLOGUE_SCENES) {
      expect(cameraAt(scene, 0, true)).toEqual(cameraAt(scene, 7, true));
      for (const l of scene.layers) expect(layerAt(l, scene, 0.3, true)).toEqual(layerAt(l, scene, 7.7, true));
    }
  });

  it('마지막 장 다음은 끝이다', () => {
    expect(nextIndex(0, 6)).toBe(1);
    expect(nextIndex(5, 6)).toBeNull();
  });
});

describe('타이틀 메뉴', () => {
  it('프롤로그 보기는 새 캠페인 바로 아래에 나온다', () => {
    const ids = titleMenu({ ...createMockTitle(true), prologue: true }).map((m) => m.id);
    expect(ids).toEqual(['continue', 'new', 'prologue', 'sandbox', 'settings', 'credits']);
  });
});
