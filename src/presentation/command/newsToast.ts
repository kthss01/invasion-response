// 멈추지 않는 소식의 알림 (결정 74): 감시를 계속하는 동안 위쪽에 잠깐 떠오른다. 지나간 소식은 왼쪽 '소식' 목록에 남는다.
// 화면을 통째로 다시 그려도 이어지도록 노드를 들고 있다. 사건 카드가 떠 있으면 가려지므로 그동안은 시간을 세지 않는다.
import './newsToast.css';
import { speakerPortrait } from '../portrait/speakerPortrait';
import { ICONS_BY_NEWS } from './eventCard';
import type { NewsView } from './model';
import { button, el, icon } from './parts';

/** 떠 있는 시간(초)과 한 번에 보이는 수 [잠정] */
export const TOAST = { sec: 6, max: 3 } as const;

interface Item {
  id: string;
  node: HTMLElement;
  left: number;
}

export class NewsToasts {
  readonly root = el('div', 'news-toasts', undefined, { role: 'status', 'aria-live': 'polite' });
  private readonly items: Item[] = [];
  private newest: string | null = null;

  /** 새 소식을 띄운다 (news 는 새것부터). 띄운 새 소식을 돌려준다 */
  sync(news: readonly NewsView[], open: (n: NewsView) => void, more: () => void): NewsView[] {
    const i = news.findIndex((n) => n.id === this.newest);
    const fresh = i < 0 ? news.slice() : news.slice(0, i);
    this.newest = news[0]?.id ?? null;
    if (fresh.length === 0) return [];
    for (const n of fresh.slice(0, TOAST.max).reverse()) {
      const b = button('', () => {
        this.drop(n.id);
        open(n);
      }, 'news-toast');
      b.dataset.news = n.id;
      const text = el('span', 'news-text');
      text.append(el('b', undefined, n.title), el('small', undefined, n.text));
      // 누가 전한 소식이면 그 사람의 얼굴을, 아니면 종류 아이콘을 앞에 둔다
      b.append(n.speaker ? speakerPortrait(n.speaker, 32) : icon(ICONS_BY_NEWS(n.type), 2), text);
      this.push(n.id, b);
    }
    const rest = fresh.length - TOAST.max;
    if (rest > 0) this.push('more', button(`소식 ${rest}건 더 보기`, () => {
      this.drop('more');
      more();
    }, 'news-toast news-more'));
    while (this.items.length > TOAST.max + 1) this.drop(this.items[0].id);
    return fresh;
  }

  /** dt 초가 지났다. paused = 사건 카드에 가려져 있다 */
  step(dt: number, paused: boolean): void {
    if (paused || this.items.length === 0) return;
    for (const it of this.items.slice()) {
      it.left -= dt;
      if (it.left <= 0) this.drop(it.id);
    }
  }

  private push(id: string, node: HTMLElement): void {
    this.drop(id);
    this.items.push({ id, node, left: TOAST.sec });
    this.root.append(node);
  }

  private drop(id: string): void {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return;
    this.items[i].node.remove();
    this.items.splice(i, 1);
  }
}
