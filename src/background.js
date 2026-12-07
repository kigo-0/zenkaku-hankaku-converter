/*
 * 右クリックメニューとキーボードショートカットで、ページ上の選択テキストを変換する。
 * 変換はページ内 (拡張機能の分離された実行環境) で行い、外部への通信はしない。
 */
importScripts('converter.js');

const MENU_PARENT = 'zenhan';
const ACTIONS = {
  'to-full': { direction: 'full', title: '全角に変換' },
  'to-half': { direction: 'half', title: '半角に変換' },
};
const CONTEXTS = ['editable', 'selection'];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_PARENT, title: '全角半角変換', contexts: CONTEXTS });
    for (const [id, { title }] of Object.entries(ACTIONS)) {
      chrome.contextMenus.create({ id, parentId: MENU_PARENT, title, contexts: CONTEXTS });
    }
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  runOnPage(info.menuItemId, tab, info.frameId);
});

chrome.commands.onCommand.addListener((command, tab) => {
  runOnPage(command, tab);
});

async function loadOptions() {
  const { options } = await chrome.storage.local.get('options');
  return ZenkakuHankaku.normalizeOptions(options);
}

async function runOnPage(actionId, tab, frameId) {
  const action = ACTIONS[actionId];
  if (!action || !tab || tab.id === undefined) return;
  const target = { tabId: tab.id };
  if (typeof frameId === 'number') target.frameIds = [frameId];
  try {
    const options = await loadOptions();
    await chrome.scripting.executeScript({ target, files: ['src/converter.js'] });
    await chrome.scripting.executeScript({ target, func: convertOnPage, args: [action.direction, options] });
  } catch (error) {
    // chrome:// やストアのページなど、拡張機能がスクリプトを実行できないページ
    console.warn('全角半角変換: このページでは変換できません', error);
  }
}

/**
 * ページ内で実行される関数。外側の変数は参照できないので、必要なものはすべてこの中に書く。
 * - 入力欄: 選択範囲 (選択していなければ入力欄全体) を変換して置き換える
 * - 入力欄以外の選択テキスト: 変換結果をクリップボードにコピーする
 */
function convertOnPage(direction, options) {
  const Z = globalThis.ZenkakuHankaku;
  const directionLabel = direction === 'full' ? '全角' : '半角';

  function toast(message) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;pointer-events:none;';
    const shadow = host.attachShadow({ mode: 'closed' });
    const box = document.createElement('div');
    box.textContent = message;
    box.style.cssText =
      'font:13px/1.5 system-ui,sans-serif;color:#fff;background:#1f2937;padding:8px 14px;' +
      'border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,.25);transition:opacity .3s;';
    shadow.appendChild(box);
    document.documentElement.appendChild(host);
    setTimeout(() => {
      box.style.opacity = '0';
      setTimeout(() => host.remove(), 300);
    }, 1800);
  }

  function deepActiveElement() {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  function hasTextSelectionApi(el) {
    if (!el || (el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT')) return false;
    try {
      return typeof el.selectionStart === 'number';
    } catch (e) {
      return false; // type="email" などは選択範囲を取得できない
    }
  }

  function replaceInTextField(el) {
    if (el.readOnly || el.disabled) return toast('この入力欄は編集できません');
    let start = el.selectionStart;
    let end = el.selectionEnd;
    if (start === end) {
      start = 0;
      end = el.value.length;
    }
    const original = el.value.slice(start, end);
    const { text, count } = Z.convertWithCount(original, direction, options);
    if (count === 0) return toast(`${directionLabel}に変換する文字はありません`);

    el.focus();
    el.setSelectionRange(start, end);
    // execCommand なら元に戻す (Ctrl+Z) が効き、React などのフレームワークにも入力が伝わる
    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, text);
    } catch (e) {
      inserted = false;
    }
    if (!inserted || el.value.slice(start, start + text.length) !== text) {
      el.setRangeText(text, start, end, 'select');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.setSelectionRange(start, start + text.length);
    toast(`${count}文字を${directionLabel}に変換しました`);
  }

  function replaceInContentEditable(selection) {
    const original = selection.toString();
    const { text, count } = Z.convertWithCount(original, direction, options);
    if (count === 0) return toast(`${directionLabel}に変換する文字はありません`);
    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, text);
    } catch (e) {
      inserted = false;
    }
    toast(inserted ? `${count}文字を${directionLabel}に変換しました` : 'この入力欄では置き換えできませんでした');
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      // フォーカスがない場合などは execCommand('copy') で代替する
      const selection = window.getSelection();
      const ranges = [];
      for (let i = 0; i < selection.rangeCount; i++) ranges.push(selection.getRangeAt(i));
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
      document.documentElement.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (e2) {
        ok = false;
      }
      ta.remove();
      selection.removeAllRanges();
      ranges.forEach((r) => selection.addRange(r));
      return ok;
    }
  }

  const el = deepActiveElement();
  if (hasTextSelectionApi(el)) return replaceInTextField(el);

  const selection = window.getSelection();
  const selectedText = selection ? selection.toString() : '';
  if (el && el.isContentEditable) {
    if (!selectedText) return toast('変換したい文字を選択してください');
    return replaceInContentEditable(selection);
  }

  if (!selectedText) return toast('変換したい文字を選択してください');
  const { text, count } = Z.convertWithCount(selectedText, direction, options);
  if (count === 0) return toast(`${directionLabel}に変換する文字はありません`);
  return copyText(text).then((ok) =>
    toast(ok ? `${directionLabel}に変換した文字をコピーしました（${count}文字を変換）` : 'コピーできませんでした')
  );
}
