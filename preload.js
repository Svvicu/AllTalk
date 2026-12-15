const { ipcRenderer } = require('electron');

const ALLOWED_HOSTS = [
  'messenger.com',
  'www.messenger.com',
  'web.whatsapp.com',
  'whatsapp.com',
  'instagram.com',
  'www.instagram.com',
  'discord.com',
  'web.telegram.org',
  'telegram.org',
];

function isExternalHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return !ALLOWED_HOSTS.some(
      (host) => parsed.hostname === host || parsed.hostname.endsWith('.' + host)
    );
  } catch (_) {
    return false;
  }
}

function attachLinkInterceptor(doc) {
  if (!doc || doc.__alltalkLinkInterceptorAttached) return;
  doc.__alltalkLinkInterceptorAttached = true;

  doc.addEventListener(
    'click',
    (e) => {
      const target = e.target;
      const anchor =
        target && typeof target.closest === 'function' ? target.closest('a[href]') : null;
      if (!anchor || !anchor.href) return;

      if (isExternalHttpUrl(anchor.href)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        ipcRenderer.sendToHost('alltalk-open-external', anchor.href);
      }
    },
    true
  );
}

function hookNotifications() {
  if (window.__alltalkNotifHooked) return;
  window.__alltalkNotifHooked = true;

  try {
    Object.defineProperty(Notification, 'permission', {
      get: () => 'granted',
      configurable: true,
    });
    Notification.requestPermission = () => Promise.resolve('granted');
  } catch (_) {}

  const OrigNotification = window.Notification;
  if (OrigNotification) {
    function HookedNotification(title, options = {}) {
      try {
        ipcRenderer.sendToHost('alltalk-notification', {
          title: String(title || ''),
          body: String(options.body || ''),
        });
      } catch (_) {}

      try {
        return new OrigNotification(title, options);
      } catch (_) {
        return {
          close: () => {},
          onclick: null,
          onclose: null,
          onerror: null,
          onshow: null,
        };
      }
    }

    HookedNotification.prototype = OrigNotification.prototype;
    Object.defineProperty(HookedNotification, 'permission', {
      get: () => 'granted',
      configurable: true,
    });
    HookedNotification.requestPermission = () => Promise.resolve('granted');
    window.Notification = HookedNotification;
  }
}

window.addEventListener('DOMContentLoaded', () => {
  hookNotifications();
  attachLinkInterceptor(document);
});