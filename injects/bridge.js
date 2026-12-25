/**
 * FB Toolkit bridge (ISOLATED world)
 * Synchronizes settings immediately at document_start to eliminate race conditions,
 * and forwards safe events between MAIN world scripts and the extension runtime.
 */
(function () {
  'use strict';

  if (window.__fb_toolkit_bridge_loaded) {
    return;
  }
  window.__fb_toolkit_bridge_loaded = true;

  const CACHE_KEY = '__fb_toolkit_settings_cache';

  function pushSettingsToMainWorld(settings) {
    if (!settings) return;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(settings));
    } catch (e) {
      // Ignore storage quota or private mode restrictions
    }
    window.postMessage({
      __fbToolkit: true,
      type: 'SYNC_SETTINGS',
      settings
    }, '*');
  }

  // Hydrate MAIN world immediately on startup and whenever extension settings change
  chrome.storage.local.get('fb_toolkit', (data) => {
    if (data?.fb_toolkit) {
      pushSettingsToMainWorld(data.fb_toolkit);
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.fb_toolkit?.newValue) {
      pushSettingsToMainWorld(changes.fb_toolkit.newValue);
    }
  });

  // Expose extension icon URL safely via DOM attribute (CSP-safe, no inline script)
  document.documentElement.dataset.fbToolkitIconUrl = chrome.runtime.getURL('icons/icon48.png');

  window.addEventListener('message', (event) => {
    if (event.source !== window) {
      return;
    }

    const data = event.data;
    if (!data || data.__fbToolkit !== true) {
      return;
    }

    if (data.type === 'ANALYTICS_INCREMENT') {
      chrome.runtime.sendMessage({
        type: 'ANALYTICS_INCREMENT',
        delta: data.delta || {}
      });
    }

    if (data.type === 'UPDATE_SETTING') {
      chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }, (settings) => {
        if (!settings) return;

        const { category, feature, value } = data.payload || {};
        if (category && feature && settings[category]) {
          if (!settings[category][feature]) {
            settings[category][feature] = {};
          }
          Object.assign(settings[category][feature], value);

          chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings });
        }
      });
    }
  });

  // Forward popup commands to MAIN world
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'PIN_IMAGES' && Array.isArray(message.urls)) {
      window.postMessage({
        __fbToolkit: true,
        type: 'PIN_IMAGES',
        urls: message.urls
      }, '*');
      sendResponse({ success: true });
    }

    if (message.type === 'UPDATE_FEED_WIDTH' && message.width != null) {
      window.postMessage({
        __fbToolkit: true,
        type: 'UPDATE_FEED_WIDTH',
        width: message.width
      }, '*');
      sendResponse({ success: true });
    }
  });
})();
