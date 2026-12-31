# Bütçem — Kişisel Bütçe Takibi

React + TypeScript + Vite + Tailwind CSS. Sunucu yok; tüm veriler tarayıcıda (LocalStorage) saklanır.

```bash
npm install
npm run dev      # geliştirme sunucusu
npm test         # hesaplama, depolama ve hesap makinesi testleri
npm run build    # tip kontrolü + üretim derlemesi
```

## Hesap modeli (gelir öncelikli)

```
  Beklenen yıllık gelir (net maaş × ay + ek gelir × ay)
+ Başlangıç bakiyesi
− Sabit giderler        (dönem içine düşen ödemeler)
− Borç / taksitler      (dönem içine düşen taksitler)
= Kullanılabilir toplam para
− Birikim hedefi
= Değişken harcama bütçesi
− Gerçekleşen harcamalar (yalnızca dönem içi)
= Kalan harcama bütçesi
÷ Kalan hafta (bu hafta dahil, Pazartesi–Pazar)
= Güncel haftalık harcama hakkı
```

## Yapı

- `src/lib/` — UI'dan bağımsız iş mantığı: `budget.ts` (tüm hesaplar), `recurrence.ts` (tekrarlayan ödeme tarihleri),
  `storage.ts` (versiyonlu şema, güvenli okuma, sürüm geçişi), `calculator.ts` (hesap makinesi), `dates.ts`, `format.ts`
- `src/state/BudgetContext.tsx` — durum ve LocalStorage kalıcılığı
- `src/components/` — ortak UI, formlar, kurulum sihirbazı, bütçe planı bölümleri, yüzen hesap makinesi
- `src/pages/` — Panel, Harcamalar, Planlananlar, Haftalık, Bütçe Planı, Ayarlar
