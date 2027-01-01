// Apply the saved scheme before the first paint, even while the app bundle loads.
try {
  const theme = localStorage.getItem("mili-theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch (_error) {
  // Storage may be disabled. Keep following the system.
}
