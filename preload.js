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

  const reportNotification = (title, options = {}) => {
    window.__alltalkLastNotificationAt = Date.now();
    try {
      ipcRenderer.sendToHost('alltalk-notification', {
        title: String(title || ''),
        body: String(options.body || ''),
        tag: String(options.tag || ''),
      });
    } catch (_) {}
  };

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
      reportNotification(title, options);

      const handlers = {
        onclick: null,
        onclose: null,
        onerror: null,
        onshow: null,
      };

      return Object.assign(
        {
          addEventListener: () => {},
          removeEventListener: () => {},
          close: () => {},
        },
        handlers
      );
    }

    HookedNotification.prototype = OrigNotification.prototype;
    Object.defineProperty(HookedNotification, 'permission', {
      get: () => 'granted',
      configurable: true,
    });
    HookedNotification.requestPermission = () => Promise.resolve('granted');
    window.Notification = HookedNotification;
  }

  try {
    const registrationProto =
      window.ServiceWorkerRegistration && window.ServiceWorkerRegistration.prototype;
    if (registrationProto && typeof registrationProto.showNotification === 'function') {
      registrationProto.showNotification = function (title, options = {}) {
        reportNotification(title, options);
        return Promise.resolve();
      };
    }
  } catch (_) {}

  try {
    const originalTitle = document.title;
    let lastReportedTitle = originalTitle;

    const titleObserver = new MutationObserver(() => {
      const title = String(document.title || '').trim();
      if (!title || title === lastReportedTitle) return;
      lastReportedTitle = title;

      const unreadTitle = /^\([0-9]+\)/.test(title);
      if (
        unreadTitle &&
        (!window.__alltalkLastNotificationAt ||
          Date.now() - window.__alltalkLastNotificationAt > 3000)
      ) {
        reportNotification(title.replace(/^\([0-9]+\)\s*/, ''), {
          body: 'Masz nową aktywność',
          tag: 'alltalk-title-fallback',
        });
      }
    });

    const titleElement = document.querySelector('title');
    if (titleElement) {
      titleObserver.observe(titleElement, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
  } catch (_) {}
}

try {
  hookNotifications();
  attachLinkInterceptor(document);
} catch (_) {}

window.addEventListener('DOMContentLoaded', () => {
  hookNotifications();
  attachLinkInterceptor(document);
});