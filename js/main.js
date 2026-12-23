(function () {
  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  app.classList.add('js');

  // ---- language ----
  // Each language is its own page; switching keeps the reader in the same section.
  document.querySelectorAll('#lang-menu a').forEach(function (a) {
    a.addEventListener('click', function () {
      var here = [].slice.call(document.querySelectorAll('main > section[id]')).filter(function (s) {
        return s.getBoundingClientRect().top < window.innerHeight * 0.4;
      }).pop();
      a.hash = here && here.id !== 'home' ? here.id : '';
    });
  });

  // ---- menus ----
  var nav = $('nav');
  var langBtn = $('lang-button');
  var menuBtn = $('menu-button');
  function toggle(btn, panel, open) {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (btn === menuBtn) nav.classList.toggle('open', open);
  }
  function closeAll() {
    toggle(langBtn, $('lang-menu'), false);
    toggle(menuBtn, $('mobile-menu'), false);
  }
  langBtn.addEventListener('click', function () {
    var open = $('lang-menu').hidden;
    closeAll();
    toggle(langBtn, $('lang-menu'), open);
  });
  menuBtn.addEventListener('click', function () {
    var open = $('mobile-menu').hidden;
    closeAll();
    toggle(menuBtn, $('mobile-menu'), open);
  });
  document.addEventListener('click', function (e) {
    if (!nav.contains(e.target) || e.target.closest('#mobile-menu a')) closeAll();
    else if (!e.target.closest('#lang')) toggle(langBtn, $('lang-menu'), false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var from = !$('lang-menu').hidden ? langBtn : !$('mobile-menu').hidden ? menuBtn : null;
    closeAll();
    if (from) from.focus();
  });

  // ---- video: the YouTube player only loads once someone asks for it ----
  $('video').addEventListener('click', function (e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    var frame = document.createElement('iframe');
    frame.src = this.getAttribute('data-embed');
    frame.title = 'Pettubtim video';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; web-share';
    frame.allowFullscreen = true;
    var box = document.createElement('div');
    box.className = this.className;
    box.appendChild(frame);
    this.replaceWith(box);
    frame.focus();
  });

  // ---- quote form ----
  // Static site, no server of our own - submissions go to Formspree (the form's
  // action), which forwards them to info@pettubtim.com.
  var form = $('quote-form');
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('quote-submit-btn');
    $('quote-error').hidden = true;
    btn.disabled = true;
    fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } })
      .then(function (r) {
        if (!r.ok) throw new Error(r.status);
        form.hidden = true;
        $('quote-success').hidden = false;
        $('quote-success').focus();
      })
      .catch(function () { $('quote-error').hidden = false; })
      .then(function () { btn.disabled = false; });
  });
  $('quote-reset').addEventListener('click', function () {
    form.reset();
    $('quote-success').hidden = true;
    form.hidden = false;
    $('q-company').focus();
  });
  // Buttons that belong to one product pick it in the form on the way there.
  document.querySelectorAll('[data-product]').forEach(function (a) {
    a.addEventListener('click', function () { $('q-product').value = a.getAttribute('data-product'); });
  });

  // The OEM page links here as /?product=oem#quote.
  if (/[?&]product=oem(&|$)/.test(location.search)) {
    $('q-product').value = document.querySelector('#oem [data-product]').getAttribute('data-product');
  }

  // ---- certificate lightbox ----
  var box = $('lightbox');
  document.querySelectorAll('[data-lightbox]').forEach(function (b) {
    b.addEventListener('click', function () {
      $('lightbox-img').src = b.getAttribute('data-lightbox');
      $('lightbox-img').alt = b.getAttribute('data-alt');
      box.showModal();
    });
  });
  box.addEventListener('click', function (e) { if (e.target.id !== 'lightbox-img') box.close(); });

  // ---- OEM label preview ----
  // Sets the name along the label's curve one letter at a time, each together with
  // its vowels and tone marks. Not an SVG <textPath>: Safari drops the letters that
  // overrun the path, leaves them out when measuring, and misplaces Thai marks.
  var ruler = document.createElement('canvas').getContext('2d');
  function curveText(g, name) {
    var css = getComputedStyle(g);
    ruler.font = css.fontWeight + ' 100px ' + css.fontFamily;
    function width(s) { return ruler.measureText(s).width / 100; }   // at font-size 1
    var arc = $('oem-arc'), middle = arc.getTotalLength() / 2, total = width(name);
    var size = Math.min(8, 38 / total);
    g.setAttribute('font-size', size.toFixed(2));
    g.textContent = '';
    var before = '';
    (name.match(/.(?:[\p{M}\u0E33]|\u200D.)*/gu) || []).forEach(function (letter) {   // 0E33 is sara am
      var from = width(before), to = width(before += letter);
      var at = middle + ((from + to) / 2 - total / 2) * size;
      var p = arc.getPointAtLength(at), a = arc.getPointAtLength(at - .5), b = arc.getPointAtLength(at + .5);
      var el = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      el.setAttribute('transform', 'translate(' + p.x.toFixed(3) + ' ' + p.y.toFixed(3) + ') rotate(' +
        (Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI).toFixed(2) + ')');
      el.textContent = letter;
      g.appendChild(el);
    });
  }
  function drawLabel() {
    var input = $('oem-brand');
    var name = input.value.trim() || input.placeholder;
    // a logo with no typed name takes the whole label
    var alone = !!logoURL && !input.value.trim();
    $('oem-bottle').classList.toggle('has-logo', !!logoURL);
    $('oem-bottle').classList.toggle('logo-only', alone);
    document.querySelectorAll('.label-logo').forEach(function (im) {
      im.setAttribute('height', alone ? 23 : 13);
    });
    document.querySelectorAll('.label-text').forEach(function (t) { curveText(t, name); });
  }
  $('oem-brand').addEventListener('input', drawLabel);

  // The visitor's logo replaces the "?". It is read straight from their
  // device through an object URL and never uploaded or added to the quote form.
  var logoInput = $('oem-logo');
  var logoURL = null;
  function showLogo(url) {
    if (logoURL) URL.revokeObjectURL(logoURL);
    logoURL = url;
    document.querySelectorAll('.label-logo').forEach(function (im) {
      if (url) im.setAttribute('href', url);
      else im.removeAttribute('href');
    });
    $('oem-logo-remove').hidden = !url;
    drawLabel();
  }
  logoInput.addEventListener('change', function () {
    var file = logoInput.files[0];
    logoInput.value = '';           // so picking the same file again still fires
    if (!file) return;
    var url = URL.createObjectURL(file);
    var probe = new Image();
    probe.onload = function () { $('oem-logo-error').hidden = true; showLogo(url); };
    probe.onerror = function () { URL.revokeObjectURL(url); $('oem-logo-error').hidden = false; };
    probe.src = url;
  });
  $('oem-logo-remove').addEventListener('click', function () {
    showLogo(null);
    logoInput.focus();
  });

  // Colours: each fieldset drives one CSS variable, from a preset or the picker.
  var studio = document.querySelector('.oem-studio');
  var colours = {};
  function luminance(hex) {
    var c = [1, 3, 5].map(function (i) {
      var v = parseInt(hex.substr(i, 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) {
    a = luminance(a) + 0.05; b = luminance(b) + 0.05;
    return Math.max(a, b) / Math.min(a, b);
  }
  function paint(name, value) {
    if (name === 'label') {
      studio.classList.toggle('no-band', value === 'none');
      // without bands the "?" keeps the last colour picked
      if (value === 'none') value = colours.label || '#1AB1E7';
    }
    colours[name] = value;
    studio.style.setProperty('--' + name, value);
    var bg = colours['label-bg'], band = colours.label;
    if (!bg || !band) return;
    // keep the name and the "?" readable on whatever background is chosen
    var ink = contrast('#06263F', bg) >= contrast('#FFFFFF', bg) ? '#06263F' : '#FFFFFF';
    studio.style.setProperty('--label-ink', ink);
    studio.style.setProperty('--label-mark', contrast(band, bg) < 2.2 ? ink : band);
  }
  document.querySelectorAll('.oem-colors').forEach(function (set) {
    var name = set.getAttribute('data-var');
    var any = set.querySelector('.swatch-any');
    var picker = any && any.querySelector('input');   // caps come in stock colours only
    set.querySelectorAll('[type="radio"]').forEach(function (r) {
      r.addEventListener('change', function () {
        paint(name, r.value);
        if (!any) return;
        any.classList.remove('on');
        any.style.removeProperty('--swatch');
        if (r.value !== 'none') picker.value = r.value.toLowerCase();
      });
      if (r.checked) paint(name, r.value);   // browsers may restore a choice on reload
    });
    if (any) picker.addEventListener('input', function () {
      set.querySelectorAll('[type="radio"]').forEach(function (r) { r.checked = false; });
      any.classList.add('on');
      any.style.setProperty('--swatch', picker.value);
      paint(name, picker.value);
    });
  });

  drawLabel();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawLabel);
  // a typed name can pull in more of the web font, which changes its width
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', drawLabel);

  // ---- scroll: nav background, process pipe, current section, action bar ----
  var steps = [].slice.call(document.querySelectorAll('.process-step'));
  steps.forEach(function (s) {
    var more = s.querySelector('.process-more');
    more.addEventListener('click', function () {
      more.setAttribute('aria-expanded', String(s.classList.toggle('open')));
    });
  });
  var pipe = document.querySelector('.process-steps');
  var photos = document.querySelectorAll('.process-frame img');
  var links = [].slice.call(document.querySelectorAll('.nav-links a'));
  var targets = links.map(function (a) { return document.querySelector(a.getAttribute('href')); });
  var bar = $('action-bar');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var vh = window.innerHeight;
    nav.classList.toggle('scrolled', window.scrollY > 24);

    var line = vh * 0.55;
    var r = pipe.getBoundingClientRect();
    pipe.style.setProperty('--fill', Math.max(0, Math.min(1, (line - r.top) / (r.height - 44))).toFixed(4));
    var active = 0;
    steps.forEach(function (s, i) {
      var on = s.getBoundingClientRect().top < line;
      s.classList.toggle('done', on);
      if (on) active = i;
    });
    photos.forEach(function (p, i) { p.classList.toggle('on', i === active); });

    var here = -1;
    targets.forEach(function (t, i) {
      var b = t.getBoundingClientRect();
      if (b.top < vh * 0.4 && b.bottom > vh * 0.4) here = i;
    });
    links.forEach(function (a, i) { a.classList.toggle('current', i === here); });

    var q = $('quote').getBoundingClientRect();
    bar.classList.toggle('on', window.scrollY > vh * 0.8 && !(q.top < vh * 0.8 && q.bottom > vh * 0.3));
  }
  function queue() { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  onScroll();

  if (!reduce && window.matchMedia('(min-width:1021px)').matches) {
    try { initWater(); } catch (e) { /* the still photo stays */ }
  }

  // ---- hero water ----
  // The lake in the hero photo answers the pointer. A small height field is
  // simulated in 2D (rings spread and die out), uploaded as a texture, and used
  // to bend the photo below its waterline. Nothing runs while the water is calm
  // or the hero is off screen, and any failure leaves the plain <img>.
  function initWater() {
    var scene = $('hero-scene');
    var hero = $('home');
    var img = scene.querySelector('img');
    var HORIZON = 0.728;            // waterline, as a fraction of the photo height
    var W = 256, H = 72;            // height field covers the photo below HORIZON
    var a = new Float32Array(W * H), b = new Float32Array(W * H);
    var pix = new Uint8Array(W * H * 4);
    var canvas = document.createElement('canvas');
    var gl = canvas.getContext('webgl', { alpha: false, antialias: false });
    if (!gl) return;

    var VS = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;v.y=1.-v.y;gl_Position=vec4(p,0.,1.);}';
    var FS = 'precision highp float;varying vec2 v;uniform sampler2D photo,wave;uniform vec4 crop;uniform float hz;' +
      'void main(){vec2 u=crop.xy+v*crop.zw;float d=(u.y-hz)/(1.-hz);vec2 o=vec2(0.);float s=0.;' +
      'if(d>0.){vec4 w=texture2D(wave,vec2(u.x,d));o=(w.rg-.5019608);' +
      // keep the bottle itself still
      'float bx=smoothstep(.660,.680,u.x)*(1.-smoothstep(.900,.919,u.x))*(1.-smoothstep(.928,.957,u.y));' +
      'float k=smoothstep(0.,.12,d)*(1.-bx);o*=k;s=clamp(o.x*.4+o.y*.6,-.035,.2);}' +
      'vec3 c=texture2D(photo,u+o*vec2(.045,.07)).rgb;gl_FragColor=vec4(c+s*vec3(.75,.95,1.),1.);}';
    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    function texture(unit, name) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
       [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]].forEach(function (p) {
        gl.texParameteri(gl.TEXTURE_2D, p[0], p[1]);
      });
      gl.uniform1i(gl.getUniformLocation(prog, name), unit);
    }
    texture(0, 'photo');
    texture(1, 'wave');
    gl.uniform1f(gl.getUniformLocation(prog, 'hz'), HORIZON);
    var uCrop = gl.getUniformLocation(prog, 'crop');
    var crop = [0, 0, 1, 1];

    // same framing as object-fit:cover; object-position:100% 25%
    function size() {
      var w = scene.clientWidth, h = scene.clientHeight;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * dpr; canvas.height = h * dpr;
      var s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      var cw = w / (img.naturalWidth * s), ch = h / (img.naturalHeight * s);
      crop = [1 - cw, (1 - ch) * 0.25, cw, ch];
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform4fv(uCrop, crop);
      draw();
    }
    function draw() {
      for (var y = 0, i = 0; y < H; y++) {
        for (var x = 0; x < W; x++, i++) {
          var dx = a[y * W + Math.min(W - 1, x + 1)] - a[y * W + Math.max(0, x - 1)];
          var dy = a[Math.min(H - 1, y + 1) * W + x] - a[Math.max(0, y - 1) * W + x];
          pix[i * 4] = Math.max(0, Math.min(255, 128 + dx * 90));
          pix[i * 4 + 1] = Math.max(0, Math.min(255, 128 + dy * 90));
          pix[i * 4 + 3] = 255;
        }
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    function step() {
      var energy = 0;
      for (var y = 1; y < H - 1; y++) {
        for (var x = 1; x < W - 1; x++) {
          var i = y * W + x;
          var v = ((a[i - 1] + a[i + 1] + a[i - W] + a[i + W]) * 0.5 - b[i]) * 0.982;
          b[i] = v;
          if (v > energy) energy = v;
        }
      }
      var t = a; a = b; b = t;
      return energy;
    }
    function drop(u, d, power) {
      var cx = u * W, cy = d * H, R = 6;
      for (var y = Math.max(1, cy - R | 0); y < Math.min(H - 1, cy + R + 1); y++) {
        for (var x = Math.max(1, cx - R | 0); x < Math.min(W - 1, cx + R + 1); x++) {
          var q = Math.hypot(x - cx, y - cy) / R;
          if (q < 1) a[y * W + x] -= power * (0.5 + 0.5 * Math.cos(q * Math.PI));
        }
      }
      wake();
    }
    var running = false, visible = true, last = 0;
    function wake() { if (!running && visible) { running = true; requestAnimationFrame(frame); } }
    function frame(t) {
      if (!visible) { running = false; return; }
      if (t - last > 14) {
        last = t;
        var e = step();
        draw();
        if (e < 0.004) { running = false; return; }
      }
      requestAnimationFrame(frame);
    }
    function start() {
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      size();
      scene.appendChild(canvas);
      window.addEventListener('resize', size);
      canvas.addEventListener('webglcontextlost', function () { visible = false; canvas.remove(); });
      new IntersectionObserver(function (en) {
        if (!canvas.isConnected) return;
        visible = en[0].isIntersecting;
        if (visible) wake();
      }).observe(hero);
      var px = 0, py = 0;
      hero.addEventListener('pointermove', function (e) {
        var r = scene.getBoundingClientRect();
        var u = crop[0] + (e.clientX - r.left) / r.width * crop[2];
        var d = (crop[1] + (e.clientY - r.top) / r.height * crop[3] - HORIZON) / (1 - HORIZON);
        if (d < 0.02 || Math.hypot(e.clientX - px, e.clientY - py) < 14) return;
        px = e.clientX; py = e.clientY;
        drop(u, d, 0.28);
      });
      // one drop on arrival shows that the water is live
      setTimeout(function () { drop(0.5, 0.42, 1); }, 700);
    }
    if (img.complete && img.naturalWidth) start();
    else img.addEventListener('load', start, { once: true });
  }
})();
