// Footer visitor counter (src/counter.php). A browser is counted once a day, however
// many pages it opens. The counter stays hidden if the server can't answer.
(function () {
  var box = document.getElementById('visitor-count');
  var KEY = 'visitor-counted';
  var today = new Date().toDateString();
  var counted = false;
  try { counted = localStorage.getItem(KEY) === today; } catch (e) {}
  fetch('/counter.php', { method: counted ? 'GET' : 'POST' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      try { localStorage.setItem(KEY, today); } catch (e) {}
      box.querySelector('b').textContent = d.count.toLocaleString('en-US');
      box.hidden = false;
    })
    .catch(function () {});
})();
