// Runs before the app loads so the first paint already uses the saved theme.
// Mirrors src/contexts/ThemeContext.tsx: light unless the founder chose dark,
// or chose "system" on a device that prefers dark.
(function () {
  try {
    var saved = localStorage.getItem('theme');
    var dark = saved === 'dark' ||
      (saved === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.add(dark ? 'dark' : 'light');
  } catch (e) {}
})();
