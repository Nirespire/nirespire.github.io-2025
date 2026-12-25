// Keeps the giscus comments on the site's theme rather than the OS's (#566).
(() => {
  const ORIGIN = 'https://giscus.app';
  let ready = false;

  const send = () => {
    const frame = document.querySelector('iframe.giscus-frame');
    const theme = document.documentElement.classList.contains('light') ? 'light' : 'dark';
    frame?.contentWindow?.postMessage({ giscus: { setConfig: { theme } } }, ORIGIN);
  };

  // giscus's first message means its frame is listening.
  window.addEventListener('message', (event) => {
    if (event.origin !== ORIGIN || ready) return;
    ready = true;
    send();
  });

  new MutationObserver(() => {
    if (ready) send();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
})();
