// Fail-safe: if the app module never starts, replace the loading skeleton with a clear error state.
(function () {
  function fail() {
    if (window.__auditloopReady) return;
    var app = document.getElementById('app');
    if (!app) return;
    app.removeAttribute('aria-busy');
    var wrap = document.createElement('div');
    wrap.className = 'wrap';
    var box = document.createElement('div');
    box.className = 'notice notice--error';
    box.setAttribute('role', 'alert');
    var h = document.createElement('h1');
    h.textContent = 'AuditLoop could not start';
    var p = document.createElement('p');
    p.textContent = 'Reload the page. Serve this folder over http (not file://) in a current browser. Your saved audits are untouched. Need a hand? ';
    var a = document.createElement('a');
    a.href = 'mailto:work@anuragtyagi.tech';
    a.textContent = 'work@anuragtyagi.tech';
    p.appendChild(a);
    box.appendChild(h);
    box.appendChild(p);
    wrap.appendChild(box);
    app.textContent = '';
    app.appendChild(wrap);
  }
  window.addEventListener('error', function (e) {
    if (!window.__auditloopReady && e && e.target && e.target.tagName === 'SCRIPT') fail();
  }, true);
  setTimeout(fail, 5000);
})();
