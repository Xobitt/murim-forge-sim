import React, { useState } from 'react';
import { CheckCheck, Gift, Mail, Ticket, X } from 'lucide-react';
import { REDEEM_CODES } from '../../core/engine';
import type { GameState } from '../../core/types';

interface Props {
  state: GameState;
  onClaimMail: (mailId: string) => void;
  onClaimAllMail: () => void;
  onRedeemCode: (code: string) => { ok: boolean; msg: string };
  onClose: () => void;
}

export const InboxModal: React.FC<Props> = ({ state, onClaimMail, onClaimAllMail, onRedeemCode, onClose }) => {
  const [tab, setTab] = useState<'inbox' | 'redeem'>('inbox');
  const [codeInput, setCodeInput] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const unclaimedCount = state.inbox.filter((m) => !m.claimed).length;

  const handleRedeem = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onRedeemCode(codeInput);
    setFeedback(res);
    if (res.ok) setCodeInput('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
      <div className="obsidian-glass flex max-h-[90dvh] w-full max-w-lg flex-col rounded-2xl border border-amber-500/40 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-amber-500/25 px-4 py-3">
          <div className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-amber-300" />
            <h2 className="font-display text-base font-bold text-amber-200">Kotak Surat & Kode Redeem</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 border-b border-zinc-800 bg-black/40 p-2">
          <button
            type="button"
            onClick={() => setTab('inbox')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border text-xs font-bold ${
              tab === 'inbox'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-zinc-800 bg-zinc-900/50 text-zinc-400'
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            Kotak Surat ({unclaimedCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('redeem')}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border text-xs font-bold ${
              tab === 'redeem'
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-zinc-800 bg-zinc-900/50 text-zinc-400'
            }`}
          >
            <Ticket className="h-3.5 w-3.5" />
            Kode Redeem
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-0">
          {tab === 'inbox' && (
            <>
              {unclaimedCount > 0 && (
                <button
                  type="button"
                  onClick={onClaimAllMail}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-amber-500 text-xs font-bold text-black hover:brightness-110"
                >
                  <CheckCheck className="h-4 w-4" />
                  Klaim Semua Surat ({unclaimedCount})
                </button>
              )}
              {state.inbox.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl border p-3 ${
                    m.claimed ? 'border-zinc-800 bg-zinc-950/50 opacity-70' : 'border-amber-500/40 bg-black/55'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-amber-200">{m.title}</div>
                      <div className="text-[10px] text-zinc-400">Dari: {m.sender}</div>
                    </div>
                    <button
                      type="button"
                      disabled={m.claimed}
                      onClick={() => onClaimMail(m.id)}
                      className={`min-h-[32px] shrink-0 rounded-lg px-2.5 text-[10px] font-bold ${
                        m.claimed ? 'bg-zinc-800 text-zinc-500' : 'bg-amber-500 text-black'
                      }`}
                    >
                      {m.claimed ? 'Diklaim' : 'Klaim'}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-zinc-200">{m.body}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-emerald-300">
                    {m.rewardGold ? <span className="rounded bg-black/60 px-1.5 py-0.5">+{m.rewardGold}g</span> : null}
                    {m.rewardJade ? (
                      <span className="rounded border border-emerald-400/50 bg-emerald-950/60 px-1.5 py-0.5 font-bold text-emerald-200">
                        +{m.rewardJade} Giok Abadi
                      </span>
                    ) : null}
                    {m.rewardStones ? <span className="rounded bg-black/60 px-1.5 py-0.5">+{m.rewardStones} Batu+</span> : null}
                    {m.rewardTickets ? <span className="rounded bg-black/60 px-1.5 py-0.5">+{m.rewardTickets} Tiket Relik</span> : null}
                    {m.rewardStabilizer ? <span className="rounded bg-black/60 px-1.5 py-0.5">+{m.rewardStabilizer} Stabilizer</span> : null}
                    {m.rewardReforge ? (
                      <span className="rounded border border-cyan-400/50 bg-cyan-950/60 px-1.5 py-0.5 font-bold text-cyan-200">
                        +{m.rewardReforge} Reforge Essence
                      </span>
                    ) : null}
                    {m.rewardTransferScrolls ? (
                      <span className="rounded border border-amber-400/50 bg-amber-950/60 px-1.5 py-0.5 font-bold text-amber-200">
                        +{m.rewardTransferScrolls} Gulungan Pewarisan
                      </span>
                    ) : null}
                    {m.rewardStarSeal ? (
                      <span className="rounded border border-amber-400/50 bg-amber-950/60 px-1.5 py-0.5 font-bold text-amber-200">
                        +{m.rewardStarSeal} Segel Bintang
                      </span>
                    ) : null}
                    {m.rewardSkillBooks ? (
                      <span className="rounded border border-sky-400/50 bg-sky-950/60 px-1.5 py-0.5 font-bold text-sky-200">
                        +{m.rewardSkillBooks} Kitab Jurus
                      </span>
                    ) : null}
                    {m.rewardBossMedals ? (
                      <span className="rounded border border-rose-400/50 bg-rose-950/60 px-1.5 py-0.5 font-bold text-rose-200">
                        +{m.rewardBossMedals} Lencana Boss
                      </span>
                    ) : null}
                    {m.rewardAbyssCoins ? (
                      <span className="rounded border border-purple-400/50 bg-purple-950/60 px-1.5 py-0.5 font-bold text-purple-200">
                        +{m.rewardAbyssCoins} Koin Abyss
                      </span>
                    ) : null}
                    {m.rewardPotions &&
                      Object.entries(m.rewardPotions).map(([k, v]) => (
                        <span key={k} className="rounded bg-black/60 px-1.5 py-0.5">
                          +{v} {k === 'qi_pill' ? 'Pil Qi' : k === 'luck_elixir' ? 'Elixir Hoki' : k}
                        </span>
                      ))}
                  </div>
                </div>
              ))}
              {state.inbox.length === 0 && (
                <div className="py-8 text-center text-xs text-zinc-500">Kotak surat kosong.</div>
              )}
            </>
          )}

          {tab === 'redeem' && (
            <div className="space-y-3">
              <form onSubmit={handleRedeem} className="flex gap-2">
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="Masukkan kode (mis. MURIM2026)"
                  className="flex-1 min-h-[42px] rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs font-bold tracking-wider text-zinc-100 uppercase outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-emerald-600 px-4 text-xs font-bold text-black hover:bg-emerald-500"
                >
                  Klaim
                </button>
              </form>
              {feedback && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    feedback.ok
                      ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200'
                      : 'border-rose-500/50 bg-rose-950/40 text-rose-200'
                  }`}
                >
                  {feedback.msg}
                </div>
              )}
              <div className="rounded-xl border border-zinc-800 bg-black/45 p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                  <Gift className="h-3.5 w-3.5" />
                  Daftar Kode Aktif (1× Klaim / Save)
                </div>
                <div className="space-y-1 text-[11px]">
                  {Object.entries(REDEEM_CODES).map(([code, def]) => {
                    const used = state.redeemedCodes.includes(code);
                    return (
                      <div
                        key={code}
                        className={`flex items-center justify-between rounded-lg px-2 py-1 ${
                          used ? 'bg-zinc-900/50 text-zinc-500 line-through' : 'bg-zinc-900/80 text-zinc-200'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={used}
                          onClick={() => setCodeInput(code)}
                          className="font-mono font-bold text-emerald-300 disabled:text-zinc-500"
                        >
                          {code}
                        </button>
                        <span className="text-[10px]">{used ? 'Terpakai' : def.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
