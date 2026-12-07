'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Z = require('../src/converter.js');

const only = (key) => Object.fromEntries(Z.CATEGORIES.map((c) => [c.key, c.key === key]));

test('数字', () => {
  assert.equal(Z.toHalfwidth('０１２３４５６７８９', only('digit')), '0123456789');
  assert.equal(Z.toFullwidth('0123456789', only('digit')), '０１２３４５６７８９');
});

test('英字', () => {
  assert.equal(Z.toHalfwidth('ＡＢＣＸＹＺａｂｃｘｙｚ', only('alpha')), 'ABCXYZabcxyz');
  assert.equal(Z.toFullwidth('ABCXYZabcxyz', only('alpha')), 'ＡＢＣＸＹＺａｂｃｘｙｚ');
});

test('ASCII記号', () => {
  const half = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
  const full = '！＂＃＄％＆＇（）＊＋，－．／：；＜＝＞？＠［＼］＾＿｀｛｜｝～';
  assert.equal(Z.toHalfwidth(full, only('asciiSymbol')), half);
  assert.equal(Z.toFullwidth(half, only('asciiSymbol')), full);
});

test('非ASCII記号', () => {
  const full = '｟｠￠￡￢￣￤￥￦│←↑→↓■○';
  const half = '⦅⦆¢£¬¯¦¥₩￨￩￪￫￬￭￮';
  assert.equal(Z.toHalfwidth(full, only('otherSymbol')), half);
  assert.equal(Z.toFullwidth(half, only('otherSymbol')), full);
});

test('空白', () => {
  assert.equal(Z.toHalfwidth('a　b', only('space')), 'a b');
  assert.equal(Z.toFullwidth('a b', only('space')), 'a　b');
});

test('カナ: 清音・小書き・記号', () => {
  const full = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンァィゥェォャュョッー。「」、・';
  const half = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜｦﾝｧｨｩｪｫｬｭｮｯｰ｡｢｣､･';
  assert.equal(Z.toHalfwidth(full, only('kana')), half);
  assert.equal(Z.toFullwidth(half, only('kana')), full);
});

test('カナ: 濁音・半濁音は 2 文字 ⇔ 1 文字', () => {
  const full = 'ガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポヴヷヺ';
  const half = 'ｶﾞｷﾞｸﾞｹﾞｺﾞｻﾞｼﾞｽﾞｾﾞｿﾞﾀﾞﾁﾞﾂﾞﾃﾞﾄﾞﾊﾞﾋﾞﾌﾞﾍﾞﾎﾞﾊﾟﾋﾟﾌﾟﾍﾟﾎﾟｳﾞﾜﾞｦﾞ';
  assert.equal(Z.toHalfwidth(full, only('kana')), half);
  assert.equal(Z.toFullwidth(half, only('kana')), full);
  assert.deepEqual(Z.convertWithCount('ｶﾞｯｺｳ', 'full'), { text: 'ガッコウ', count: 4 });
});

test('カナ: 単独の濁点・半濁点と結合文字', () => {
  assert.equal(Z.toFullwidth('ﾞﾟ'), '゛゜');
  assert.equal(Z.toFullwidth('ｱﾞ'), 'ア゛'); // 濁音のない文字はくっつけない
  assert.equal(Z.toHalfwidth('゛゜'), 'ﾞﾟ');
  assert.equal(Z.toHalfwidth('ガパ'), 'ｶﾞﾊﾟ'); // 分解形 (NFD) のガ・パ
});

test('ひらがな・漢字・全角のみの文字はそのまま', () => {
  const text = 'ひらがな漢字ヰヱヵヶ〜“”‘’';
  assert.equal(Z.toHalfwidth(text), text);
  assert.equal(Z.toFullwidth(text), text);
});

test('サロゲートペアや絵文字を壊さない', () => {
  assert.equal(Z.toHalfwidth('𠮷野家🍣ＡＢ'), '𠮷野家🍣AB');
  assert.equal(Z.toFullwidth('𠮷野家🍣AB'), '𠮷野家🍣ＡＢ');
});

test('無効にしたカテゴリは変換しない', () => {
  const opts = { ...Z.DEFAULT_OPTIONS, kana: false, space: false };
  assert.equal(Z.toHalfwidth('ＡＢＣ　カナ１２３', opts), 'ABC　カナ123');
  assert.equal(Z.toFullwidth('ABC ｶﾅ123', opts), 'ＡＢＣ ｶﾅ１２３');
  const none = Object.fromEntries(Z.CATEGORIES.map((c) => [c.key, false]));
  assert.equal(Z.toFullwidth('ABC ｶﾅ123', none), 'ABC ｶﾅ123');
});

test('カナ無効時は「ｶﾞ」をまとめて扱わない', () => {
  assert.equal(Z.toFullwidth('ｶﾞ', { ...Z.DEFAULT_OPTIONS, kana: false }), 'ｶﾞ');
});

test('混在テキストの往復', () => {
  const half = 'Hello, World! 123 ｺﾝﾆﾁﾊ｡ ﾊﾟｿｺﾝ ¥1,000';
  const full = 'Ｈｅｌｌｏ，　Ｗｏｒｌｄ！　１２３　コンニチハ。　パソコン　￥１，０００';
  assert.equal(Z.toFullwidth(half), full);
  assert.equal(Z.toHalfwidth(full), half);
});

test('変換文字数と不正な引数', () => {
  assert.deepEqual(Z.convertWithCount('ａｂc', 'half'), { text: 'abc', count: 2 });
  assert.equal(Z.convert(null, 'half'), '');
  assert.throws(() => Z.convert('a', 'zenkaku'), TypeError);
});
