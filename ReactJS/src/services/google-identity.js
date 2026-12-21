let pendingRequest;

// Google Identity Services is only needed when Google login is configured.
export function loadGoogleIdentity({ windowObject = window, documentObject = document, timeoutMs = 15000 } = {}) {
  if (windowObject.google?.accounts?.id) return Promise.resolve(windowObject.google.accounts.id);
  if (pendingRequest) return pendingRequest;

  pendingRequest = new Promise((resolve, reject) => {
    const script = documentObject.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    let timer;
    const cleanup = () => {
      clearTimeout(timer);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
    };
    const fail = () => {
      cleanup();
      script.remove();
      reject(new Error('Không tải được đăng nhập Google. Vui lòng thử lại.'));
    };
    const onLoad = () => {
      const identity = windowObject.google?.accounts?.id;
      if (!identity) { fail(); return; }
      cleanup();
      resolve(identity);
    };
    const onError = () => fail();
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    timer = setTimeout(fail, timeoutMs);
    try { documentObject.head.appendChild(script); } catch { fail(); }
  }).finally(() => {
    pendingRequest = undefined;
  });
  return pendingRequest;
}
