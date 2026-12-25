// Runs before first paint so a dark-theme visitor never sees a flash of ivory.
(function () {
  var t = null;
  try { t = localStorage.getItem('pdf-editor:theme'); } catch (e) { /* storage blocked */ }
  if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]').content = t === 'dark' ? '#271d18' : '#f8f4ec';
})();
