import type { Locale } from '../../../constants';

const labels = {
  de: ['Räume', 'Vier Elemente'], es: ['Salas', 'Cuatro elementos'], fr: ['Salles', 'Quatre éléments'],
  id: ['Ruangan', 'Empat elemen'], ja: ['部屋数', '4属性'], ko: ['방 수', '4개 속성'],
  pt: ['Salas', 'Quatro elementos'], th: ['จำนวนห้อง', 'สี่ธาตุ'], 'zh-CN': ['房间数', '四种元素'],
  'zh-Hans': ['房间数', '四种元素'], 'zh-Hans-SG': ['房间数', '四种元素'],
};
export const sequentialTranslations: Partial<Record<Locale, Record<string, string>>> =
  Object.fromEntries(Object.entries(labels).map(([locale, [rooms, four]]) => [locale, { Rooms: rooms, 'Four elements': four }]));
