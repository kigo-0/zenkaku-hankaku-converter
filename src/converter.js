/*
 * 全角 ⇔ 半角 変換ロジック
 *
 * ポップアップ・バックグラウンド (Service Worker)・ページへの注入スクリプト・
 * Node.js のテストから共通で読み込めるよう、クラシックスクリプト兼 CommonJS として書いている。
 * 外部への通信は一切行わない。
 */
(function (root) {
  'use strict';

  /** 変換する文字の種類 */
  const CATEGORIES = [
    { key: 'digit', label: '数字', example: '０１２ ⇔ 012' },
    { key: 'alpha', label: '英字', example: 'ＡＢｃ ⇔ ABc' },
    { key: 'kana', label: 'カナ', example: 'ガッコウ。 ⇔ ｶﾞｯｺｳ｡' },
    { key: 'asciiSymbol', label: 'ASCII記号', example: '！＃（） ⇔ !#()' },
    { key: 'otherSymbol', label: '非ASCII記号', example: '￥→■ ⇔ ¥￫￭' },
    { key: 'space', label: '空白', example: '全角スペース ⇔ 半角スペース' },
  ];

  const DEFAULT_OPTIONS = Object.freeze(
    CATEGORIES.reduce((acc, c) => {
      acc[c.key] = true;
      return acc;
    }, {})
  );

  // カテゴリごとの対応表。toHalf: 全角 → 半角, toFull: 半角 → 全角
  const tables = {};
  for (const c of CATEGORIES) tables[c.key] = { toHalf: new Map(), toFull: new Map() };

  /**
   * 対応を登録する。同じ半角文字に複数の全角文字が対応する場合、半角 → 全角は先に登録したものを使う。
   * @param {'both'|'toHalf'} dir
   */
  function add(category, full, half, dir = 'both') {
    const t = tables[category];
    if (!t.toHalf.has(full)) t.toHalf.set(full, half);
    if (dir === 'both' && !t.toFull.has(half)) t.toFull.set(half, full);
  }

  const ch = String.fromCharCode;
  const isDigit = (c) => c >= 0x30 && c <= 0x39;
  const isAlpha = (c) => (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);

  // 数字・英字・ASCII記号: U+0021–U+007E ⇔ U+FF01–U+FF5E
  for (let c = 0x21; c <= 0x7e; c++) {
    const category = isDigit(c) ? 'digit' : isAlpha(c) ? 'alpha' : 'asciiSymbol';
    add(category, ch(c + 0xfee0), ch(c));
  }

  // 空白
  add('space', '　', ' ');

  // 非ASCII記号 (Unicode の互換分解に基づく対応)
  [
    ['｟', '⦅'],
    ['｠', '⦆'],
    ['￠', '¢'],
    ['￡', '£'],
    ['￢', '¬'],
    ['￣', '¯'],
    ['￤', '¦'],
    ['￥', '¥'],
    ['￦', '₩'],
    ['│', '￨'],
    ['←', '￩'],
    ['↑', '￪'],
    ['→', '￫'],
    ['↓', '￬'],
    ['■', '￭'],
    ['○', '￮'],
  ].forEach(([full, half]) => add('otherSymbol', full, half));

  // カナ: 清音・小書き・長音・句読点
  const FULL_KANA = '。「」、・ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン';
  const HALF_KANA = '｡｢｣､･ｦｧｨｩｪｫｬｭｮｯｰｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ';
  for (let i = 0; i < FULL_KANA.length; i++) add('kana', FULL_KANA[i], HALF_KANA[i]);

  // カナ: 濁音・半濁音 (半角では「清音 + ﾞ/ﾟ」の 2 文字になる)
  const DAKUTEN = 'ﾞ';
  const HANDAKUTEN = 'ﾟ';
  const VOICED = 'ガギグゲゴザジズゼゾダヂヅデドバビブベボヴヷヺ';
  const VOICED_BASE = 'カキクケコサシスセソタチツテトハヒフヘホウワヲ';
  for (let i = 0; i < VOICED.length; i++) add('kana', VOICED[i], HALF_KANA[FULL_KANA.indexOf(VOICED_BASE[i])] + DAKUTEN);
  const SEMI_VOICED = 'パピプペポ';
  const SEMI_VOICED_BASE = 'ハヒフヘホ';
  for (let i = 0; i < SEMI_VOICED.length; i++) add('kana', SEMI_VOICED[i], HALF_KANA[FULL_KANA.indexOf(SEMI_VOICED_BASE[i])] + HANDAKUTEN);

  // カナ: 単独の濁点・半濁点。半角 → 全角では表示が崩れにくい非結合の ゛゜ にする
  add('kana', '゛', DAKUTEN);
  add('kana', '゜', HANDAKUTEN);
  add('kana', '゙', DAKUTEN, 'toHalf'); // 結合用濁点
  add('kana', '゚', HANDAKUTEN, 'toHalf'); // 結合用半濁点

  /** 有効なカテゴリを合成した対応表のキャッシュ */
  const mergedCache = new Map();

  function normalizeOptions(options) {
    const result = {};
    for (const c of CATEGORIES) {
      result[c.key] = options && typeof options[c.key] === 'boolean' ? options[c.key] : DEFAULT_OPTIONS[c.key];
    }
    return result;
  }

  function getMergedTable(direction, options) {
    const key = direction + ':' + CATEGORIES.map((c) => (options[c.key] ? 1 : 0)).join('');
    let table = mergedCache.get(key);
    if (!table) {
      table = new Map();
      const prop = direction === 'full' ? 'toFull' : 'toHalf';
      for (const c of CATEGORIES) {
        if (!options[c.key]) continue;
        for (const [from, to] of tables[c.key][prop]) table.set(from, to);
      }
      mergedCache.set(key, table);
    }
    return table;
  }

  /**
   * 変換して、変換した文字数も返す。
   * @param {string} text
   * @param {'full'|'half'} direction full: 全角へ, half: 半角へ
   * @param {Object<string, boolean>} [options] カテゴリごとの有効/無効 (省略時はすべて有効)
   * @returns {{ text: string, count: number }}
   */
  function convertWithCount(text, direction, options) {
    if (direction !== 'full' && direction !== 'half') {
      throw new TypeError('direction must be "full" or "half"');
    }
    const table = getMergedTable(direction, normalizeOptions(options));
    const chars = Array.from(String(text ?? ''));
    let out = '';
    let count = 0;
    for (let i = 0; i < chars.length; i++) {
      // 半角 → 全角では「ｶﾞ」のような 2 文字の組を先に調べる
      if (direction === 'full' && i + 1 < chars.length) {
        const pair = table.get(chars[i] + chars[i + 1]);
        if (pair !== undefined) {
          out += pair;
          count++;
          i++;
          continue;
        }
      }
      const mapped = table.get(chars[i]);
      if (mapped !== undefined) {
        out += mapped;
        count++;
      } else {
        out += chars[i];
      }
    }
    return { text: out, count };
  }

  /**
   * @param {string} text
   * @param {'full'|'half'} direction
   * @param {Object<string, boolean>} [options]
   * @returns {string}
   */
  function convert(text, direction, options) {
    return convertWithCount(text, direction, options).text;
  }

  const api = Object.freeze({
    CATEGORIES,
    DEFAULT_OPTIONS,
    normalizeOptions,
    convert,
    convertWithCount,
    toFullwidth: (text, options) => convert(text, 'full', options),
    toHalfwidth: (text, options) => convert(text, 'half', options),
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.ZenkakuHankaku = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
