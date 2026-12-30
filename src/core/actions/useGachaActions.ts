import { useCallback } from 'react';
import { audioEngine } from '../audio';
import {
  GACHA_BANNER_MAP,
  buyStarDustShopPure,
  incrementQuestProgressPure,
  pullGachaPure,
  setGachaWishlistPure,
  setRelicFocusGemPure,
  toggleGachaSkipPure,
} from '../engine';
import { services } from '../../services';
import type { GachaBannerId, GachaBatchResult, GachaPullCount, GemKind } from '../types';
import type { ActionDeps } from './types';

/** Thin glue hook for v3.6a Paviliun Gacha (3 Banners, Wishlist/Focus, Pity, Skip, Toko Pity) */
export function useGachaActions({ stateRef, setState, pushToast }: ActionDeps) {
  const handlePullGacha = useCallback(
    (
      bannerId: GachaBannerId,
      count: GachaPullCount,
    ): { ok: false; error: string } | { ok: true; batch: GachaBatchResult } => {
      const nowMs = services.time.getNowMs();
      const seed =
        (nowMs ^
          ((stateRef.current.gacha?.banners?.[bannerId]?.totalPulls ?? 0) * 2654435761) ^
          (count * 97)) >>>
        0;
      const res = pullGachaPure(stateRef.current, bannerId, count, seed, nowMs);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return res;
      }

      const nextState = incrementQuestProgressPure(
        res.state,
        'gacha',
        count,
        services.time.getDailyKey(nowMs),
        services.time.getWeeklyKey(nowMs),
      );
      stateRef.current = nextState;
      setState(nextState);

      const hasTop = res.batch.results.some((r) => r.grade === 'ssr');
      audioEngine.playGong(hasTop || count === 10 ? 'grand' : 'medium');
      const bName = GACHA_BANNER_MAP[bannerId].shortName;
      pushToast(
        hasTop
          ? `JACKPOT ${bName}! Tarikan ${count}× meraih hasil Puncak (+${res.batch.totalStarDust} Star Dust)!`
          : `Tarikan ${count}× ${bName} selesai (+${res.batch.totalStarDust} Star Dust).`,
        hasTop ? 'amber' : 'jade',
      );
      return { ok: true, batch: res.batch };
    },
    [pushToast, setState, stateRef],
  );

  const handleSetGachaWishlist = useCallback(
    (bannerId: 'hero' | 'inner_art', ids: string[]): boolean => {
      const res = setGachaWishlistPure(stateRef.current, bannerId, ids);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      pushToast(
        `Wishlist ${GACHA_BANNER_MAP[bannerId].shortName} diperbarui (${res.wishlist.length}/3)!`,
        'jade',
      );
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleSetRelicFocusGem = useCallback(
    (kind: GemKind): boolean => {
      const res = setRelicFocusGemPure(stateRef.current, kind);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      pushToast(`Fokus warna Batu Roh diubah ke ${kind.toUpperCase()} (65% Rate-Up)!`, 'jade');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleToggleGachaSkip = useCallback(() => {
    const next = toggleGachaSkipPure(stateRef.current);
    stateRef.current = next;
    setState(next);
  }, [setState, stateRef]);

  const handleBuyStarDustShop = useCallback(
    (shopItemId: string, choiceId?: string): boolean => {
      const res = buyStarDustShopPure(stateRef.current, shopItemId, choiceId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      pushToast(`Toko Pity: berhasil menukar ${res.rewardLabel}!`, 'amber');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  return {
    handlePullGacha,
    handleSetGachaWishlist,
    handleSetRelicFocusGem,
    handleToggleGachaSkip,
    handleBuyStarDustShop,
  };
}
