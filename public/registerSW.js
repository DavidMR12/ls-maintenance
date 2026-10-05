// Conservé pour les anciennes versions de index.html encore en cache : même enregistrement que précédemment.
if('serviceWorker' in navigator) {window.addEventListener('load', () => {navigator.serviceWorker.register('/sw.js', { scope: '/' })})}
