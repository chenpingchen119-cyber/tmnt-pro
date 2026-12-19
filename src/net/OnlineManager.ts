import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://uhshuqkxmmiinryqsujh.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_inprP8DwlqK1xj607ZUTmw_lBLwecUY';

export type NetRole = 'offline' | 'p1' | 'p2' | 'spec';

export interface RemoteInputPayload {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punch: boolean;
  kick: boolean;
  sp: boolean;
  dash: boolean;
}

export interface FighterSnap {
  x: number;
  y: number;
  facing: number;
  hp: number;
  maxHp: number;
  trailHp: number;
  state: string;
  hasBall: boolean;
  combo: number;
}

export interface BattleSnapshot {
  p1Idx: number;
  p2Idx: number;
  stageIdx: number;
  p1: FighterSnap;
  p2: FighterSnap;
  timer: number;
  p1Wins: number;
  p2Wins: number;
  roundNum: number;
  banner: string;
  bannerFrames: number;
  ball: { x: number; y: number } | null;
}

class OnlineManager {
  private sb: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private readonly myId = 'F_' + Math.random().toString(36).slice(2, 9);
  private readonly joinedAt = Date.now();

  public role: NetRole = 'offline';
  public roomId = 'TMNT-01';
  public p2Input: RemoteInputPayload = { left: false, right: false, up: false, down: false, punch: false, kick: false, sp: false, dash: false };
  public latestSnap: BattleSnapshot | null = null;

  public onStartMatch?: (data: { p1Idx: number; p2Idx: number; stageIdx: number }) => void;

  public initUI() {
    const params = new URLSearchParams(window.location.search);
    const urlRoom = params.get('room');
    const inp = document.getElementById('room-inp') as HTMLInputElement | null;
    const btnOnline = document.getElementById('btn-online');
    const btnInvite = document.getElementById('btn-invite');

    if (urlRoom && inp) {
      inp.value = urlRoom;
      this.connect(urlRoom);
    }

    btnOnline?.addEventListener('click', () => {
      if (this.role !== 'offline') {
        this.disconnect();
      } else {
        this.connect(inp?.value.trim() || 'TMNT-01');
      }
    });

    btnInvite?.addEventListener('click', async () => {
      const r = inp?.value.trim() || 'TMNT-01';
      if (this.role === 'offline') await this.connect(r);
      const url = `${window.location.href.split('?')[0]}?room=${encodeURIComponent(r)}`;
      try {
        await navigator.clipboard.writeText(url);
        this.setBadge(`已复制约战链接 (${r})`, true);
      } catch {
        window.prompt('复制约战链接发给好友：', url);
      }
    });
  }

  public async connect(room: string) {
    this.roomId = room.replace(/[^a-zA-Z0-9_-]/g, '') || 'TMNT-01';
    if (!this.sb) this.sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    if (this.channel) await this.sb.removeChannel(this.channel);

    this.setBadge('连接中...', false);
    this.channel = this.sb.channel(`tmnt-pro-${this.roomId}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: this.myId } },
    });

    this.channel
      .on('presence', { event: 'sync' }, () => {
        if (!this.channel) return;
        const st = this.channel.presenceState();
        const members: { id: string; joinedAt: number }[] = [];
        for (const list of Object.values(st)) {
          if (list && list[0]) members.push(list[0] as unknown as { id: string; joinedAt: number });
        }
        members.sort((a, b) => (a.joinedAt - b.joinedAt) || a.id.localeCompare(b.id));
        const idx = members.findIndex((m) => m.id === this.myId);
        this.role = idx <= 0 ? 'p1' : (idx === 1 ? 'p2' : 'spec');
        const label = this.role === 'p1' ? `联机P1(房主) · ${members.length}人` : (this.role === 'p2' ? `联机P2 · ${members.length}人` : `观战席 · ${members.length}人`);
        this.setBadge(label, true);
        const btn = document.getElementById('btn-online');
        if (btn) btn.textContent = '断开';
      })
      .on('broadcast', { event: 'p2_inp' }, ({ payload }) => {
        if (this.role === 'p1' && payload) this.p2Input = payload as RemoteInputPayload;
      })
      .on('broadcast', { event: 'snap' }, ({ payload }) => {
        if (this.role !== 'p1' && payload) this.latestSnap = payload as BattleSnapshot;
      })
      .on('broadcast', { event: 'start_match' }, ({ payload }) => {
        if (this.role !== 'p1' && payload && this.onStartMatch) {
          this.onStartMatch(payload as { p1Idx: number; p2Idx: number; stageIdx: number });
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED' && this.channel) {
          await this.channel.track({ id: this.myId, joinedAt: this.joinedAt });
        }
      });
  }

  public async disconnect() {
    if (this.sb && this.channel) {
      await this.sb.removeChannel(this.channel);
      this.channel = null;
    }
    this.role = 'offline';
    this.latestSnap = null;
    this.setBadge('单人模式', false);
    const btn = document.getElementById('btn-online');
    if (btn) btn.textContent = '联机';
  }

  public sendP2Input(inp: RemoteInputPayload) {
    this.channel?.send({ type: 'broadcast', event: 'p2_inp', payload: inp }).catch(() => {});
  }

  public sendSnap(snap: BattleSnapshot) {
    this.channel?.send({ type: 'broadcast', event: 'snap', payload: snap }).catch(() => {});
  }

  public sendStartMatch(p1Idx: number, p2Idx: number, stageIdx: number) {
    this.channel?.send({ type: 'broadcast', event: 'start_match', payload: { p1Idx, p2Idx, stageIdx } }).catch(() => {});
  }

  private setBadge(text: string, live: boolean) {
    const el = document.getElementById('net-status');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('live', live);
  }
}

export const onlineManager = new OnlineManager();