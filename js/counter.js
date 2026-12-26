// Footer visitor figures (src/counter.php). A browser is counted once a day, however
// many pages it opens. The box stays hidden if the server can't answer.
(function () {
  var box = document.getElementById('visitors');
  var KEY = 'visitor-counted';
  var today = new Date().toDateString();
  var counted = false;
  try { counted = localStorage.getItem(KEY) === today; } catch (e) {}
  fetch('/counter.php', { method: counted ? 'GET' : 'POST' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      try { localStorage.setItem(KEY, today); } catch (e) {}
      var since = new Date(d.since + 'T00:00').toLocaleDateString(document.documentElement.lang, { day: 'numeric', month: 'short', year: 'numeric' });
      box.querySelectorAll('[data-visitors]').forEach(function (el) {
        var name = el.dataset.visitors;
        el.textContent = name === 'since' ? since : d[name].toLocaleString('en-US');
      });
      box.hidden = false;
    })
    .catch(function () {});
})();
