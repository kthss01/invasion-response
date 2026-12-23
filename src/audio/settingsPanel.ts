// 소리 설정 버튼과 작은 패널 (화면 구석 고정). 버스별 음량 슬라이더와 음소거. M 키는 index.ts 에서 처리한다.
import './audio.css';
import type { AudioEngine } from './engine';
import { BUS_IDS, type BusId } from './settings';

const LABELS: Record<BusId, string> = { master: '전체', sfx: '효과음', music: '음악', ui: '단말기' };

export class AudioSettingsPanel {
  readonly root: HTMLDivElement;
  private readonly toggle: HTMLButtonElement;
  private readonly panel: HTMLDivElement;
  private readonly rows = new Map<BusId, { range: HTMLInputElement; mute: HTMLInputElement }>();
  private readonly voice: HTMLInputElement;

  constructor(
    host: HTMLElement,
    private readonly engine: AudioEngine,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'audio-ctl';
    this.toggle = document.createElement('button');
    this.toggle.type = 'button';
    this.toggle.className = 'audio-toggle';
    this.toggle.tabIndex = -1; // 키보드 포커스로 Enter·Space 가 눌리지 않도록
    this.toggle.addEventListener('click', () => this.setOpen(this.panel.classList.contains('hidden')));

    this.panel = document.createElement('div');
    this.panel.className = 'audio-panel hidden';
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-label', '소리 설정');
    const head = document.createElement('div');
    head.className = 'audio-head';
    head.textContent = '■ 음향 채널';
    this.panel.append(head);

    for (const bus of BUS_IDS) {
      const row = document.createElement('label');
      row.className = 'audio-row';
      const name = document.createElement('span');
      name.textContent = LABELS[bus];
      const range = document.createElement('input');
      range.type = 'range';
      range.min = '0';
      range.max = '100';
      range.tabIndex = -1;
      range.setAttribute('aria-label', `${LABELS[bus]} 음량`);
      range.addEventListener('input', () => engine.setVolume(bus, Number(range.value) / 100));
      // 조절이 끝나면 포커스를 돌려 이동 키가 슬라이더에 묶이지 않게 한다
      range.addEventListener('change', () => range.blur());
      const mute = document.createElement('input');
      mute.type = 'checkbox';
      mute.tabIndex = -1;
      mute.title = '음소거';
      mute.setAttribute('aria-label', `${LABELS[bus]} 음소거`);
      mute.addEventListener('change', () => {
        engine.setMuted(bus, mute.checked);
        mute.blur();
      });
      row.append(name, range, mute);
      this.panel.append(row);
      this.rows.set(bus, { range, mute });
    }
    // 대원 음성 (장전 외침 음성 합성, 결정 46)
    const voiceRow = document.createElement('label');
    voiceRow.className = 'audio-row audio-voice';
    const voiceName = document.createElement('span');
    voiceName.textContent = '대원 음성 (시스템 목소리)';
    this.voice = document.createElement('input');
    this.voice.type = 'checkbox';
    this.voice.tabIndex = -1;
    this.voice.title = '장전 외침을 브라우저 시스템 목소리로 말한다 (기본 꺼짐, 결정 73)';
    this.voice.setAttribute('aria-label', '대원 음성 켜기');
    this.voice.addEventListener('change', () => {
      engine.setVoice(this.voice.checked);
      this.voice.blur();
    });
    voiceRow.append(voiceName, this.voice);
    this.panel.append(voiceRow);

    const hint = document.createElement('div');
    hint.className = 'audio-hint';
    hint.textContent = 'M: 전체 음소거';
    this.panel.append(hint);

    this.root.append(this.panel, this.toggle);
    host.append(this.root);
    engine.onChange(() => this.sync());
    this.sync();
  }

  setOpen(open: boolean): void {
    this.panel.classList.toggle('hidden', !open);
    this.toggle.setAttribute('aria-expanded', String(open));
  }

  sync(): void {
    const s = this.engine.settings;
    const muted = s.muted.master;
    this.toggle.textContent = muted ? '🔇' : '🔊';
    this.toggle.title = muted ? '소리 꺼짐 (M)' : '소리 설정 (M: 음소거)';
    this.toggle.setAttribute('aria-label', this.toggle.title);
    this.root.classList.toggle('muted', muted);
    for (const [bus, r] of this.rows) {
      const v = String(Math.round(s.volume[bus] * 100));
      if (r.range.value !== v) r.range.value = v;
      r.mute.checked = s.muted[bus];
    }
    this.voice.checked = s.voice;
  }
}
