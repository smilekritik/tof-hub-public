import type { Locale } from '../../../constants';

const zh = ['房间数', '四种元素', '基础生命值倍率', '战斗时间减少 {seconds} 秒'];
const labels = {
  de: ['Räume', 'Vier Elemente', 'Basis-TP-Multiplikator', '−{seconds} s Kampfzeit'],
  es: ['Salas', 'Cuatro elementos', 'Multiplicador de PS base', '−{seconds} s de combate'],
  fr: ['Salles', 'Quatre éléments', 'Multiplicateur de PV de base', '−{seconds} s de combat'],
  id: ['Ruangan', 'Empat elemen', 'Pengali HP dasar', '−{seconds} detik waktu tempur'],
  ja: ['部屋数', '4属性', '基本HP倍率', '戦闘時間 −{seconds}秒'],
  ko: ['방 수', '4개 속성', '기본 HP 배율', '전투 시간 −{seconds}초'],
  pt: ['Salas', 'Quatro elementos', 'Multiplicador de PV base', '−{seconds} s de combate'],
  th: ['จำนวนห้อง', 'สี่ธาตุ', 'ตัวคูณ HP พื้นฐาน', 'เวลาต่อสู้ −{seconds} วินาที'],
  'zh-CN': zh, 'zh-Hans': zh, 'zh-Hans-SG': zh,
};
export const sequentialTranslations: Partial<Record<Locale, Record<string, string>>> =
  Object.fromEntries(Object.entries(labels).map(([locale, [rooms, four, multiplier, time]]) => [locale, {
    Rooms: rooms, 'Four elements': four, 'Base HP multiplier': multiplier, '−{seconds} seconds of combat': time,
  }]));
