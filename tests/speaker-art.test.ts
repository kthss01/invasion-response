import { describe, expect, it } from 'vitest';
import { SPEAKERS, type SpeakerId } from '../src/content/commandLines';
import { SPEAKER_PX, renderSpeaker } from '../src/presentation/portrait/speakerArt';

const IDS = Object.keys(SPEAKERS) as SpeakerId[];

describe('말하는 사람의 얼굴', () => {
  it('네 사람 모두 32×32 를 빈틈없이 채우고, 다시 그려도 같다', () => {
    for (const id of IDS) {
      const a = renderSpeaker(id);
      expect(a.length).toBe(SPEAKER_PX * SPEAKER_PX * 4);
      for (let i = 3; i < a.length; i += 4) expect(a[i]).toBe(255);
      expect(Array.from(renderSpeaker(id))).toEqual(Array.from(a));
    }
  });

  it('서로 뚜렷이 다르다 (픽셀의 3할 이상)', () => {
    for (let i = 0; i < IDS.length; i++) {
      for (let j = i + 1; j < IDS.length; j++) {
        const a = renderSpeaker(IDS[i]);
        const b = renderSpeaker(IDS[j]);
        let diff = 0;
        for (let k = 0; k < a.length; k += 4) if (a[k] !== b[k] || a[k + 1] !== b[k + 1] || a[k + 2] !== b[k + 2]) diff++;
        expect(diff / (SPEAKER_PX * SPEAKER_PX)).toBeGreaterThan(0.3);
      }
    }
  });
});
