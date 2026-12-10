// 설정: 언어, AI 엔진, Gemini 키(기기에만 저장). 키를 저장하면 바로 확인하고 AI 버전도 자동으로 고른다.
import { h, section, toast } from '../ui.js';
import { t, LANGUAGES, languageName, setLanguage } from '../i18n/index.js';
import { getSetting, setSetting } from '../store.js';
import { DEFAULT_SETTINGS } from '../defaults.js';
import { APP_VERSION } from '../version.js';
import { usageLine } from './quota.js';
import { listModels, pickDefaultModel, rankModels } from '../ai/gemini.js';

export async function render({ rerender }) {
  const s = await getSetting('app', DEFAULT_SETTINGS);
  let models = s.geminiModel ? [{ id: s.geminiModel }] : [];
  const save = () => setSetting('app', s);

  const keyInput = h('input', {
    class: 'input mono', type: 'password', value: s.geminiKey, placeholder: t('settings.keyPlaceholder'),
    autocomplete: 'off', autocapitalize: 'off', spellcheck: false
  });
  const showBtn = h('button', {
    class: 'btn ghost',
    onclick: () => {
      const hidden = keyInput.type === 'password';
      keyInput.type = hidden ? 'text' : 'password';
      showBtn.textContent = hidden ? t('settings.hide') : t('settings.show');
    }
  }, t('settings.show'));

  const status = h('p', { class: 'status', role: 'status' },
    s.geminiKey && s.geminiModel ? t('settings.keyReady') : '');
  if (s.geminiKey && s.geminiModel) status.className = 'status ok';

  const modelSelect = h('select', { class: 'input', onchange: (e) => { s.geminiModel = e.target.value; save(); } });
  const fillModels = () => modelSelect.replaceChildren(
    ...(models.length ? [] : [h('option', { value: '' }, t('settings.modelAuto'))]),
    ...models.map((m) => h('option', { value: m.id, selected: m.id === s.geminiModel }, m.id))
  );
  fillModels();

  // 저장하고 바로 확인: 키로 Google에 'AI 목록'만 물어본다 (사용 한도를 거의 쓰지 않음).
  const saveAndCheck = async () => {
    s.geminiKey = keyInput.value.trim();
    await save();
    status.className = 'status';
    if (!s.geminiKey) { status.textContent = t('settings.keyEmpty'); return; }
    status.textContent = t('settings.checking');
    try {
      models = await listModels(s.geminiKey);
      // Google이 막은 버전(D35)은 고르지 않는다
      let usable = models.filter((m) => !(s.blockedModels || []).includes(m.id));
      if (!usable.length) { s.blockedModels = []; usable = models; } // 다 막혔다면 기록을 비우고 새로 시작
      if (!usable.some((m) => m.id === s.geminiModel)) s.geminiModel = pickDefaultModel(usable);
      s.geminiFallbacks = rankModels(usable).filter((id) => id !== s.geminiModel).slice(0, 4);
      await save(); fillModels();
      status.className = 'status ok';
      status.textContent = t('settings.keyReady');
      toast(t('settings.keySaved'));
    } catch (e) {
      const map = { badkey: 'settings.keyBad', offline: 'settings.offline' };
      status.className = 'status error';
      status.textContent = map[e.kind] ? t(map[e.kind]) : t('settings.checkFail', { message: e.message });
    }
  };

  return h('div', {},
    section(t('settings.geminiKey'),
      h('p', { class: 'hint' }, t('settings.geminiKeyHint')),
      h('div', { class: 'row' }, keyInput, showBtn),
      h('button', { class: 'btn primary wide', onclick: saveAndCheck }, t('settings.saveAndCheck')),
      status
    ),
    section(t('settings.engine'),
      h('p', { class: 'hint' }, t('settings.engineHint')),
      h('label', { class: 'radio' }, h('input', { type: 'radio', name: 'engine', checked: true }), t('settings.engineGemini')),
      h('label', { class: 'radio disabled' }, h('input', { type: 'radio', name: 'engine', disabled: true }), t('settings.engineClaude'))
    ),
    section(t('settings.language'),
      h('select', {
        class: 'input',
        onchange: async (e) => { s.language = e.target.value; await save(); await setLanguage(s.language); rerender(); }
      }, LANGUAGES.map((code) => h('option', { value: code, selected: code === s.language }, languageName(code)))),
      h('p', { class: 'hint' }, t('settings.languageHint'))
    ),
    section(t('settings.privacy'),
      h('p', { class: 'hint' }, t('settings.privacyText')),
      h('p', { class: 'hint' }, t('settings.storageText'))
    ),
    h('details', { class: 'card advanced' },
      h('summary', {}, t('settings.advanced')),
      h('p', { class: 'hint' }, t('settings.modelHint')),
      modelSelect,
      h('button', {
        class: 'btn ghost wide',
        onclick: async () => { s.geminiKey = ''; s.geminiModel = ''; keyInput.value = ''; models = []; await save(); fillModels(); status.textContent = ''; toast(t('settings.keyCleared')); }
      }, t('settings.clearKey')),
      usageLine(),
      h('p', { class: 'hint' }, `${t('app.name')} · ${t('app.version', { version: APP_VERSION })}`)
    )
  );
}
