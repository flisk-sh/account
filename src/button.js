// "Sign in with Flisk": turns every <a data-flisk-signin data-return="https://yoursite/auth"> into the button. The link goes to
// login.flisk.si/start; nothing else is loaded and no data is sent until the visitor clicks.
export const BUTTON_JS = `(() => {
  const LOGIN = 'https://login.flisk.si/start?return=';
  const css = 'display:inline-flex;align-items:center;gap:.5rem;padding:.55rem 1rem;border-radius:.5rem;background:#0b0b0d;color:#fff;font:600 15px/1 system-ui,sans-serif;text-decoration:none;border:1px solid #22c55e';
  const mark = '<svg width="16" height="16" viewBox="0 0 32 32" aria-hidden="true"><path d="M12 8H8v16h4M14 16h10m-4-4 4 4-4 4" fill="none" stroke="#22c55e" stroke-width="3.5"/></svg>';
  for (const a of document.querySelectorAll('a[data-flisk-signin]')) {
    const back = a.dataset.return;
    if (!/^https:\\/\\//.test(back || '')) { console.warn('data-return must be an https address'); continue; }
    a.href = LOGIN + encodeURIComponent(back);
    a.style.cssText = css;
    a.innerHTML = mark + '<span>Sign in with Flisk</span>';
  }
})();
`;
