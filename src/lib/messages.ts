/**
 * UI'dan bağımsız katmanların (storage, reset, context) kullanıcıya göstereceği metinler hazır cümle
 * olarak değil, çeviri anahtarı + değerler olarak döner. Böylece metin, gösterildiği anda etkin dilde
 * çözülür ve dil değişince kendiliğinden güncellenir.
 */
import type { TranslationKey } from '../i18n/keys';

/** Değer bir mesaj olabilir: gösterim anında o da çevrilir (ör. kapsam adı). */
export type MessageValues = Record<string, string | number | Message>;

export interface Message {
  key: TranslationKey;
  values?: MessageValues;
}

export const msg = (key: TranslationKey, values?: MessageValues): Message => (values ? { key, values } : { key });
