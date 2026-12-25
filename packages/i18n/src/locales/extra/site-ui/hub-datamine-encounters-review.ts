import type { Locale } from '../../../constants';

// Datamine A2 encounter and item preview controls. EN source, DE, ES, FR, ID, JA, KO, PT-BR, TH, ZH-CN.
const rows = [
  ['View full card', 'Vollständige Karte ansehen', 'Ver ficha completa', 'Afficher la fiche complète', 'Lihat kartu lengkap', 'カード全体を表示', '전체 카드 보기', 'Ver ficha completa', 'ดูการ์ดแบบเต็ม', '查看完整卡片'],
  ['FCE boss mechanics', 'FCE-Bossmechaniken', 'Mecánicas de jefes de FCE', 'Mécaniques des boss FCE', 'Mekanisme bos FCE', 'FCEのボスギミック', 'FCE 보스 기믹', 'Mecânicas dos chefes de FCE', 'กลไกบอส FCE', 'FCE首领机制'],
  ['Frontier Clash Evolution: boss mechanics and final-wave stats.', 'Frontier Clash Evolution: Bossmechaniken und Werte der letzten Welle.', 'Frontier Clash Evolution: mecánicas de jefes y estadísticas de la última oleada.', 'Frontier Clash Evolution : mécaniques des boss et statistiques de la dernière vague.', 'Frontier Clash Evolution: mekanisme bos dan statistik gelombang terakhir.', 'Frontier Clash Evolution：ボスギミックと最終ウェーブのステータス。', 'Frontier Clash Evolution: 보스 기믹 및 최종 웨이브 능력치.', 'Frontier Clash Evolution: mecânicas dos chefes e atributos da última onda.', 'Frontier Clash Evolution: กลไกบอสและค่าสถานะของระลอกสุดท้าย', 'Frontier Clash Evolution：首领机制与最终波次属性。'],
  ['Open boss', 'Bosskarte öffnen', 'Abrir ficha del jefe', 'Ouvrir la fiche du boss', 'Buka kartu bos', 'ボスカードを開く', '보스 카드 열기', 'Abrir ficha do chefe', 'เปิดการ์ดบอส', '打开首领卡片'],
  ['Fit to screen', 'An Bildschirm anpassen', 'Ajustar a la pantalla', 'Adapter à l’écran', 'Sesuaikan ke layar', '画面に合わせる', '화면에 맞추기', 'Ajustar à tela', 'พอดีหน้าจอ', '适应屏幕'],
  ['Actual size (1:1)', 'Originalgröße (1:1)', 'Tamaño real (1:1)', 'Taille réelle (1:1)', 'Ukuran asli (1:1)', '実際のサイズ（1:1）', '실제 크기 (1:1)', 'Tamanho real (1:1)', 'ขนาดจริง (1:1)', '原始尺寸（1:1）'],
  ['Not provided in the dataset.', 'Im Datensatz nicht enthalten.', 'No figura en los datos.', 'Non renseigné dans les données.', 'Tidak tersedia dalam data.', 'データに記載されていません。', '데이터에 제공되지 않습니다.', 'Não consta nos dados.', 'ไม่มีข้อมูลในชุดข้อมูล', '数据集中未提供。'],
  ['Exact game names, IDs and item data.', 'Exakte Namen, IDs und Gegenstandsdaten aus dem Spiel.', 'Nombres, ID y datos exactos de los objetos del juego.', 'Noms, identifiants et données exacts des objets du jeu.', 'Nama, ID, dan data item sesuai dengan data game.', 'ゲーム内の正確な名前・ID・アイテムデータ。', '게임 내 정확한 이름, ID 및 아이템 데이터.', 'Nomes, IDs e dados exatos dos itens do jogo.', 'ชื่อ ID และข้อมูลไอเทมที่ตรงกับข้อมูลเกม', '准确的游戏名称、ID及道具数据。'],
  ['Find by ID', 'Nach ID suchen', 'Buscar por ID', 'Chercher par ID', 'Cari berdasarkan ID', 'IDで検索', 'ID로 검색', 'Buscar por ID', 'ค้นหาด้วย ID', '按ID查找'],
  ['In catalog', 'Im Katalog', 'En el catálogo', 'Dans le catalogue', 'Dalam katalog', 'カタログ内', '카탈로그 내', 'No catálogo', 'ในแค็ตตาล็อก', '目录中'],
  ['Name or ID in catalog', 'Name oder ID im Katalog', 'Nombre o ID en el catálogo', 'Nom ou ID dans le catalogue', 'Nama atau ID dalam katalog', 'カタログ内の名前またはID', '카탈로그 내 이름 또는 ID', 'Nome ou ID no catálogo', 'ชื่อหรือ ID ในแค็ตตาล็อก', '目录中的名称或ID'],
  ['Search full catalog', 'Gesamten Katalog durchsuchen', 'Buscar en todo el catálogo', 'Rechercher dans tout le catalogue', 'Cari di seluruh katalog', '全カタログを検索', '전체 카탈로그 검색', 'Buscar no catálogo completo', 'ค้นหาทั้งแค็ตตาล็อก', '搜索完整目录'],
  ['Catalog examples', 'Katalogbeispiele', 'Ejemplos del catálogo', 'Exemples du catalogue', 'Contoh dari katalog', 'カタログの例', '카탈로그 예시', 'Exemplos do catálogo', 'ตัวอย่างในแค็ตตาล็อก', '目录示例'],
  ['Item examples', 'Gegenstandsbeispiele', 'Ejemplos de objetos', 'Exemples d’objets', 'Contoh item', 'アイテム例', '아이템 예시', 'Exemplos de itens', 'ตัวอย่างไอเทม', '道具示例'],
  ['Game ID', 'Spiel-ID', 'ID del juego', 'ID du jeu', 'ID dalam game', 'ゲーム内ID', '게임 ID', 'ID do jogo', 'ID ในเกม', '游戏ID'],
  ['Original (CN)', 'Originalname (CN)', 'Nombre original (CN)', 'Nom d’origine (CN)', 'Nama asli (CN)', '原文（中国語）', '원문 (중국어)', 'Original (chinês)', 'ต้นฉบับ (ภาษาจีน)', '中文原名'],
  ['Description', 'Beschreibung', 'Descripción', 'Détails', 'Deskripsi', '説明', '설명', 'Descrição', 'คำอธิบาย', '说明'],
  ['Full description', 'Vollständige Beschreibung', 'Descripción completa', 'Description complète', 'Deskripsi lengkap', '説明全文', '전체 설명', 'Descrição completa', 'คำอธิบายฉบับเต็ม', '完整说明'],
  ['Listing allowed', 'Einstellen erlaubt', 'Se puede poner a la venta', 'Mise en vente autorisée', 'Boleh dijual', '出品可能', '판매 등록 가능', 'Venda permitida', 'ลงขายได้', '可以上架'],
  ['Listing prohibited', 'Einstellen nicht erlaubt', 'No se puede poner a la venta', 'Mise en vente interdite', 'Tidak boleh dijual', '出品不可', '판매 등록 불가', 'Venda proibida', 'ลงขายไม่ได้', '禁止上架'],
  ['Not known', 'Unbekannt', 'Desconocido', 'Inconnu', 'Tidak diketahui', '不明', '알 수 없음', 'Desconhecido', 'ไม่ทราบ', '未知'],
  ['Limits, not market prices.', 'Grenzwerte, keine Marktpreise.', 'Límites, no precios de mercado.', 'Limites, pas prix du marché.', 'Batas harga, bukan harga pasar.', '出品価格の範囲であり、市場価格ではありません。', '가격 제한이며 시장 가격이 아닙니다.', 'Limites, não preços de mercado.', 'ช่วงราคาที่กำหนด ไม่ใช่ราคาตลาด', '价格限制，不代表市场价格。'],
  ['CN and description unavailable.', 'Chinesischer Name und Beschreibung fehlen.', 'Nombre chino y descripción no disponibles.', 'Nom chinois et description indisponibles.', 'Nama CN dan deskripsi tidak tersedia.', '中国語名と説明は未収録です。', '중국어 이름과 설명이 없습니다.', 'Nome em chinês e descrição indisponíveis.', 'ไม่มีชื่อภาษาจีนและคำอธิบาย', '暂无中文名称和说明。'],
  ['In the item catalog', 'Im Gegenstandskatalog', 'En el catálogo de objetos', 'Dans le catalogue d’objets', 'Dalam katalog item', 'アイテムカタログで見る', '아이템 카탈로그에서 보기', 'No catálogo de itens', 'ในแค็ตตาล็อกไอเทม', '在道具目录中查看'],
  ['Mechanic', 'Mechanik', 'Mecánica', 'Mécanique', 'Mekanisme', 'ギミック', '기믹', 'Mecânica', 'กลไก', '机制'],
  ['* Countdown start is unconfirmed.', '* Der Startzeitpunkt des Countdowns ist nicht bestätigt.', '* No se ha confirmado cuándo empieza la cuenta atrás.', '* Le début du compte à rebours n’est pas confirmé.', '* Awal hitung mundur belum dikonfirmasi.', '* カウントダウンの開始時点は未確認です。', '* 카운트다운 시작 시점은 확인되지 않았습니다.', '* O início da contagem regressiva não foi confirmado.', '* ยังไม่ยืนยันจุดเริ่มต้นของการนับถอยหลัง', '* 倒计时的起始时点尚未确认。'],
  ['Tactics: ', 'Taktik: ', 'Táctica: ', 'Tactique : ', 'Taktik: ', '攻略：', '공략: ', 'Tática: ', 'กลยุทธ์: ', '打法：'],
  ['Encounter mechanics and parameters for the selected raid.', 'Kampfmechaniken und Werte des ausgewählten Raids.', 'Mecánicas de combate y parámetros de la incursión seleccionada.', 'Mécaniques de combat et paramètres du raid sélectionné.', 'Mekanisme pertempuran dan parameter raid yang dipilih.', '選択したレイドの戦闘ギミックとパラメーター。', '선택한 레이드의 전투 기믹 및 수치.', 'Mecânicas de combate e parâmetros da incursão selecionada.', 'กลไกการต่อสู้และค่าต่าง ๆ ของเรดที่เลือก', '所选团队副本的战斗机制与参数。'],
  ['Open raid', 'Raid öffnen', 'Abrir incursión', 'Ouvrir le raid', 'Buka raid', 'レイドを開く', '레이드 열기', 'Abrir incursão', 'เปิดเรด', '打开团队副本'],
  ['MMO · Stage data', 'MMO · Abschnittsdaten', 'MMO · Datos de fase', 'MMO · Données d’étape', 'MMO · Data tahap', 'MMO · ステージデータ', 'MMO · 스테이지 데이터', 'MMO · Dados da fase', 'MMO · ข้อมูลด่าน', 'MMO · 关卡数据'],
  ['Min. level', 'Mindeststufe', 'Nivel mín.', 'Niv. min.', 'Level min.', '最低レベル', '최소 레벨', 'Nível mín.', 'เลเวลขั้นต่ำ', '最低等级'],
  ['Roles A/F/B', 'Rollen A/F/B', 'Funciones A/F/B', 'Rôles A/F/B', 'Peran A/F/B', '役割（攻撃/堅毅/恩恵）', '역할 (공격/강인/은혜)', 'Funções A/F/B', 'บทบาท A/F/B', '定位（强攻/坚毅/恩赐）'],
  ['Full text', 'Volltext', 'Texto completo', 'Texte complet', 'Teks lengkap', '全文', '전체 텍스트', 'Texto completo', 'ข้อความฉบับเต็ม', '全文'],
  ['No mechanics are configured in the available client data.', 'In den verfügbaren Clientdaten sind keine Mechaniken hinterlegt.', 'No hay mecánicas configuradas en los datos disponibles del cliente.', 'Aucune mécanique n’est définie dans les données client disponibles.', 'Tidak ada mekanisme yang ditetapkan pada data klien yang tersedia.', '入手可能なクライアントデータにギミックの設定はありません。', '제공된 클라이언트 데이터에 기믹이 설정되어 있지 않습니다.', 'Não há mecânicas configuradas nos dados disponíveis do cliente.', 'ไม่มีการกำหนดกลไกในข้อมูลไคลเอนต์ที่มีอยู่', '现有客户端数据中未配置机制。'],
  ['Tactics tip', 'Taktikhinweis', 'Consejo táctico', 'Conseil tactique', 'Kiat taktik', '攻略のヒント', '공략 팁', 'Dica de tática', 'เคล็ดลับกลยุทธ์', '打法提示'],
  ['Challenge · G = 10⁷ HP', 'Challenge · G = 10⁷ LP', 'Desafío · G = 10⁷ PV', 'Défi · G = 10⁷ PV', 'Tantangan · G = 10⁷ HP', '挑戦 · G = 10⁷ HP', '도전 · G = 10⁷ HP', 'Desafio · G = 10⁷ PV', 'ท้าทาย · G = 10⁷ HP', '挑战 · G = 10⁷ 生命值'],
] as const satisfies readonly (readonly [string,string,string,string,string,string,string,string,string,string])[];

const columns = ['de', 'es', 'fr', 'id', 'ja', 'ko', 'pt', 'th', 'zh-CN'] as const;
export const hubDatamineEncountersReviewTranslations: Partial<Record<Locale, Readonly<Record<string, string>>>> = Object.fromEntries(
  columns.map((locale, index) => [locale, Object.fromEntries(rows.map(row => [row[0], row[index+1]]))]),
);
