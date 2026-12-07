'use strict';

(function () {
  const Z = window.ZenkakuHankaku;
  // file:// で直接開いた場合などは chrome.storage がないので、保存せずに動かす
  const storage = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local ? chrome.storage.local : null;

  const $ = (id) => document.getElementById(id);
  const input = $('input');
  const outputs = { full: $('output-full'), half: $('output-half') };
  const counts = { full: $('count-full'), half: $('count-half') };
  const checkboxes = {};
  let options = { ...Z.DEFAULT_OPTIONS };

  if (new URLSearchParams(location.search).has('tab')) {
    document.body.classList.add('in-tab');
    $('open-tab').hidden = true;
  }

  // 文字種のチェックボックス
  for (const c of Z.CATEGORIES) {
    const label = document.createElement('label');
    label.className = 'category';
    label.title = c.example;
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = c.key;
    box.addEventListener('change', () => {
      options[c.key] = box.checked;
      onOptionsChanged();
    });
    label.append(box, document.createTextNode(c.label));
    $('categories').appendChild(label);
    checkboxes[c.key] = box;
  }

  function setAll(value) {
    for (const c of Z.CATEGORIES) options[c.key] = value;
    onOptionsChanged();
  }

  function onOptionsChanged() {
    renderOptions();
    update();
    if (storage) storage.set({ options });
  }

  function renderOptions() {
    for (const c of Z.CATEGORIES) checkboxes[c.key].checked = options[c.key];
  }

  function update() {
    const text = input.value;
    $('input-length').textContent = text ? `${Array.from(text).length}文字` : '';
    for (const direction of ['full', 'half']) {
      const result = Z.convertWithCount(text, direction, options);
      outputs[direction].value = result.text;
      counts[direction].textContent = text ? `${result.count}文字を変換` : '';
    }
  }

  let saveTimer = 0;
  function saveInputSoon() {
    if (!storage) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => storage.set({ input: input.value }), 300);
  }

  let statusTimer = 0;
  function showStatus(message) {
    const status = $('status');
    status.textContent = message;
    status.classList.add('visible');
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => status.classList.remove('visible'), 1500);
  }

  async function copy(textarea) {
    if (!textarea.value) return showStatus('コピーする文字がありません');
    try {
      await navigator.clipboard.writeText(textarea.value);
    } catch (e) {
      textarea.select();
      document.execCommand('copy');
    }
    showStatus('コピーしました');
  }

  input.addEventListener('input', () => {
    update();
    saveInputSoon();
  });
  $('select-all').addEventListener('click', () => setAll(true));
  $('clear-all').addEventListener('click', () => setAll(false));
  $('clear-input').addEventListener('click', () => {
    input.value = '';
    update();
    saveInputSoon();
    input.focus();
  });
  document.querySelectorAll('button.copy').forEach((button) => {
    button.addEventListener('click', () => copy($(button.dataset.target)));
  });
  $('open-tab').addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      chrome.tabs.create({ url: chrome.runtime.getURL('src/popup.html?tab') });
      window.close();
    }
  });

  async function init() {
    if (storage) {
      const saved = await storage.get(['options', 'input']);
      options = Z.normalizeOptions(saved.options);
      if (typeof saved.input === 'string' && !input.value) input.value = saved.input;
    }
    renderOptions();
    update();
    input.focus();
    input.select();
  }

  init();
})();
