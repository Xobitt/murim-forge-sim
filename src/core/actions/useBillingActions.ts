import { useCallback } from 'react';
import { audioEngine } from '../audio';
import { services } from '../../services';
import type { ActionDeps } from './types';

export function useBillingActions({ stateRef, setState, pushToast }: ActionDeps) {
  const handlePurchaseTopUp = useCallback(
    (productId: string): boolean => {
      const res = services.billing.purchaseProduct(stateRef.current, productId);
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playGong('grand');
      const bonusNote = res.doubled ? ' (BONUS 2× Pertama!)' : '';
      pushToast(`${res.product.title}: +${res.jadeGained.toLocaleString('id-ID')} Giok Abadi${bonusNote}!`, 'jade');
      if (res.product.priceIdr >= 79000) {
        services.worldFeed.broadcastEvent({
          tag: 'Dunia',
          text: `${res.state.workshopName} menjadi Patron ${res.product.title}!`,
          color: '#34d399',
        });
      }
      return true;
    },
    [pushToast, setState, stateRef],
  );

  const handleBuyJadeShopItem = useCallback(
    (itemId: string, chosenHeroId?: string): boolean => {
      const res = services.billing.buyJadeShopItem(stateRef.current, itemId, { chosenHeroId });
      if (!res.ok) {
        pushToast(res.error, 'crimson');
        return false;
      }
      stateRef.current = res.state;
      setState(res.state);
      audioEngine.playCoins();
      pushToast(`Berhasil membeli ${res.item.title}!`, 'amber');
      return true;
    },
    [pushToast, setState, stateRef],
  );

  return {
    handlePurchaseTopUp,
    handleBuyJadeShopItem,
  };
}
