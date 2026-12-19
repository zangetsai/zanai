/* ZanCode — UI-расширения плагинов: api.addWelcomeCard, api.on, api.call, внедрение стилей/скриптов */
(function () {
  'use strict';
  const Z = window.Zan;
  Z.pluginCards = [];

  Z.loadPluginUi = function (list) {
    document.querySelectorAll('style[data-zc-plugin], script[data-zc-plugin]').forEach((el) => el.remove());
    Z.pluginCards = [];
    const arr = Array.isArray(list) ? list : [];
    for (const p of arr) {
      if (p.style) {
        const st = document.createElement('style');
        st.setAttribute('data-zc-plugin', p.id || 'plugin');
        st.textContent = p.style;
        document.head.appendChild(st);
      }
    }
    for (const p of arr) {
      if (!p.script) continue;
      const api = {
        call: (method, params) => Z.api(method, params || {}),
        on: (type, fn) => Z.on(type, fn),
        toast: (text) => Z.toast(String(text), 'ok'),
        addWelcomeCard: (card) => {
          if (!card || typeof card !== 'object') return;
          Z.pluginCards.push({
            pluginId: p.id,
            pluginName: p.name || p.id,
            title: String(card.title || p.name || 'Плагин'),
            text: String(card.text || ''),
            prompt: String(card.prompt || '')
          });
          Z.fire('plugin.welcome.updated');
        }
      };
      try {
        // eslint-disable-next-line no-new-func
        new Function('api', '"use strict";\n' + p.script + '\n//# sourceURL=zancode-plugin-' + String(p.id || 'ui').replace(/[^\w.-]/g, '_') + '.js')(api);
      } catch (e) {
        console.error('plugin ui error', p.id, e);
        Z.toast('Ошибка UI плагина «' + (p.name || p.id) + '»: ' + (e && e.message ? e.message : e), 'err');
      }
    }
  };
})();
