import { InventoryItem } from './types';

export interface ItemEffect {
  effectLabel: string;
  useVerb: string;
  scoreBonus: number;
  speedBoostSec: number;
  clearSpeedingWarning: boolean;
}

const ITEM_EFFECTS: Record<string, ItemEffect> = {
  'Soğuk Su': {
    effectLabel: '+75 Puan · 10 sn enerji & hız',
    useVerb: 'içildi',
    scoreBonus: 75,
    speedBoostSec: 10,
    clearSpeedingWarning: false,
  },
  'Enerji İçeceği': {
    effectLabel: '+120 Puan · 18 sn süper hız',
    useVerb: 'içildi',
    scoreBonus: 120,
    speedBoostSec: 18,
    clearSpeedingWarning: false,
  },
  'Atıştırmalık Paket': {
    effectLabel: '+90 Puan · 12 sn enerji',
    useVerb: 'yendi',
    scoreBonus: 90,
    speedBoostSec: 12,
    clearSpeedingWarning: false,
  },
  'Türk Kahvesi': {
    effectLabel: '+140 Puan · 15 sn odak & hız',
    useVerb: 'içildi',
    scoreBonus: 140,
    speedBoostSec: 15,
    clearSpeedingWarning: false,
  },
  'Demli Çay': {
    effectLabel: '+80 Puan · 10 sn dinçlik',
    useVerb: 'içildi',
    scoreBonus: 80,
    speedBoostSec: 10,
    clearSpeedingWarning: false,
  },
  'Tost Menü': {
    effectLabel: '+160 Puan · 16 sn tam enerji',
    useVerb: 'yendi',
    scoreBonus: 160,
    speedBoostSec: 16,
    clearSpeedingWarning: false,
  },
  'Çıtır Simit': {
    effectLabel: '+70 Puan · 10 sn enerji',
    useVerb: 'yendi',
    scoreBonus: 70,
    speedBoostSec: 10,
    clearSpeedingWarning: false,
  },
  'Su Böreği': {
    effectLabel: '+150 Puan · 16 sn enerji',
    useVerb: 'yendi',
    scoreBonus: 150,
    speedBoostSec: 16,
    clearSpeedingWarning: false,
  },
  'Baklava Kutusu': {
    effectLabel: '+260 Puan · 20 sn ekstra hız',
    useVerb: 'yendi',
    scoreBonus: 260,
    speedBoostSec: 20,
    clearSpeedingWarning: false,
  },
  'Araç Kamerası': {
    effectLabel: '+250 Puan · Hız takibini temizler',
    useVerb: 'takıldı',
    scoreBonus: 250,
    speedBoostSec: 0,
    clearSpeedingWarning: true,
  },
  'Akıllı Saat': {
    effectLabel: '+200 Puan · 15 sn refleks hızı',
    useVerb: 'takıldı',
    scoreBonus: 200,
    speedBoostSec: 15,
    clearSpeedingWarning: false,
  },
  'Kablosuz Kulaklık': {
    effectLabel: '+180 Puan · Odak & motivasyon',
    useVerb: 'takıldı',
    scoreBonus: 180,
    speedBoostSec: 10,
    clearSpeedingWarning: false,
  },
  'Yarış Ceketi': {
    effectLabel: '+300 Puan · 20 sn yarış modu',
    useVerb: 'giyildi',
    scoreBonus: 300,
    speedBoostSec: 20,
    clearSpeedingWarning: false,
  },
  'Güneş Gözlüğü': {
    effectLabel: '+180 Puan · Karizma & net görüş',
    useVerb: 'takıldı',
    scoreBonus: 180,
    speedBoostSec: 8,
    clearSpeedingWarning: false,
  },
  'Deri Eldiven': {
    effectLabel: '+160 Puan · 18 sn sürüş hakimiyeti',
    useVerb: 'giyildi',
    scoreBonus: 160,
    speedBoostSec: 18,
    clearSpeedingWarning: false,
  },
  'Performans Lastik Seti': {
    effectLabel: '+320 Puan · 25 sn yol tutuş & hız',
    useVerb: 'takıldı',
    scoreBonus: 320,
    speedBoostSec: 25,
    clearSpeedingWarning: false,
  },
  'Seramik Boya Koruma': {
    effectLabel: '+300 Puan · Araç koruma & parlaklık',
    useVerb: 'uygulandı',
    scoreBonus: 300,
    speedBoostSec: 0,
    clearSpeedingWarning: true,
  },
  'Turbo Hava Filtresi': {
    effectLabel: '+280 Puan · 22 sn turbo gücü',
    useVerb: 'takıldı',
    scoreBonus: 280,
    speedBoostSec: 22,
    clearSpeedingWarning: false,
  },
};

const DEFAULT_EFFECT: ItemEffect = {
  effectLabel: '+100 Puan · Anında etki',
  useVerb: 'kullanıldı',
  scoreBonus: 100,
  speedBoostSec: 10,
  clearSpeedingWarning: false,
};

export function getItemEffect(name: string): ItemEffect {
  return ITEM_EFFECTS[name] ?? DEFAULT_EFFECT;
}

export function addItemToInventory(
  inventory: readonly InventoryItem[],
  item: { name: string; category: string; price: number },
): InventoryItem[] {
  const existingIdx = inventory.findIndex((entry) => entry.name === item.name);
  if (existingIdx >= 0) {
    return inventory.map((entry, idx) =>
      idx === existingIdx ? { ...entry, quantity: entry.quantity + 1 } : entry,
    );
  }
  return [
    ...inventory,
    {
      name: item.name,
      category: item.category,
      price: item.price,
      quantity: 1,
    },
  ];
}

export function useSingleInventoryItem(
  inventory: readonly InventoryItem[],
  itemName: string,
): {
  inventory: InventoryItem[];
  usedItem: InventoryItem | null;
  effect: ItemEffect;
  notice: string;
} {
  const targetIdx = inventory.findIndex((entry) => entry.name === itemName);
  if (targetIdx < 0) {
    return {
      inventory: [...inventory],
      usedItem: null,
      effect: DEFAULT_EFFECT,
      notice: '',
    };
  }

  const target = inventory[targetIdx];
  const effect = getItemEffect(target.name);
  const nextInventory: InventoryItem[] = [];
  for (let i = 0; i < inventory.length; i++) {
    const entry = inventory[i];
    if (i !== targetIdx) {
      nextInventory.push(entry);
    } else if (entry.quantity > 1) {
      nextInventory.push({ ...entry, quantity: entry.quantity - 1 });
    }
  }

  const remaining = target.quantity - 1;
  const remainingText = remaining > 0 ? ` (Kalan: ${remaining})` : ' (Tükendi)';
  const notice = `${target.name} ${effect.useVerb} · ${effect.effectLabel}${remainingText}`;

  return {
    inventory: nextInventory,
    usedItem: target,
    effect,
    notice,
  };
}

export function countTotalInventoryItems(
  inventory: readonly InventoryItem[],
): number {
  let total = 0;
  for (let i = 0; i < inventory.length; i++) {
    total += inventory[i].quantity;
  }
  return total;
}
