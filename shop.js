'use strict';
{
  const $ = id => document.getElementById(id);
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

  // Brewing. The tea in the photo is recoloured pixel by pixel, keeping its light and shadow.
  const cv = $('glass'), cx = cv.getContext('2d', { willReadFrequently: true });
  const SHAPE = [[262, 143], [404, 139], [396, 215], [386, 258], [352, 266], [312, 266], [276, 258], [268, 215]]; // photo is 600 units wide
  let raw = null, mask = null;
  const photo = new Image(); photo.src = 'img/glass.webp';
  photo.decode().then(() => {
    const w = cv.width = 1500, h = cv.height = Math.round(1500 * photo.naturalHeight / photo.naturalWidth), k = w / 600;
    cx.filter = 'blur(5px)'; cx.beginPath(); SHAPE.forEach(p => cx.lineTo(p[0] * k, p[1] * k)); cx.fill(); cx.filter = 'none';
    mask = cx.getImageData(0, 0, w, h).data.filter((_, i) => i % 4 === 3);
    cx.drawImage(photo, 0, 0, w, h); raw = cx.getImageData(0, 0, w, h); brew();
  }).catch(() => {});
  function pour(c, milk) {
    if (!raw) return;
    const out = new ImageData(new Uint8ClampedArray(raw.data), raw.width), d = out.data;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      const o = i * 4, r = d[o], g = d[o + 1], b = d[o + 2]; let red = Math.min(1, Math.max(0, (r - b) / (r + 1) * 1.6 - .25)) * mask[i] / 255;
      if (!red) continue;
      if (milk) red = Math.min(mask[i] / 255, red * 2.5); // milk hides what is behind it
      const l = (r * .5 + g * .35 + b * .15) / 105, q = milk ? .55 + l * .45 : .12 + l * .95;
      d[o] = r + (Math.min(255, c[0] * q) - r) * red; d[o + 1] = g + (Math.min(255, c[1] * q) - g) * red; d[o + 2] = b + (Math.min(255, c[2] * q) - b) * red;
    }
    cx.putImageData(out, 0, 0);
  }
  const shades = [[0, [240, 226, 196]], [1, [250, 190, 80]], [3, [226, 98, 22]], [5, [168, 34, 14]], [8, [74, 16, 10]]];
  const words = [
    [0, 'Hot water with a leaf in it. Give it a moment.'],
    [0.5, 'Pale and mostly scent. Good if you want to drink it all afternoon.'],
    [2, 'Bright and light, with a little bite at the end.'],
    [3, 'This is where we stop. Full colour, still sweet.'],
    [4.5, 'Strong. It can take milk now, and is better for it.'],
    [6, 'Bitter and drying. People who like it really like it.'],
  ];
  function brew() {
    const m = +$('steep').value, milk = $('milk').checked;
    let i = shades.findIndex(s => s[0] >= m); if (i < 1) i = 1;
    const [a, ca] = shades[i - 1], [b, cb] = shades[i];
    let c = mix(ca, cb, (m - a) / (b - a));
    if (milk) c = mix(c, [226, 180, 138], 0.7);
    pour(c, milk);
    $('mins').textContent = m + ' min';
    $('steep').setAttribute('aria-valuetext', m + ' minutes');
    let w = words.filter(x => x[0] <= m).pop()[1];
    if (milk && m < 4.5) w = 'Too weak for milk. Leave the leaf in until five minutes or so.';
    $('verdict').textContent = w;
  }
  $('steep').oninput = $('milk').onchange = brew; brew();

  // 4.5 kg of leaf against 1 kg of tea, half a kilo each
  const leaf = '<img src="img/sprig-top.webp" alt="" loading="lazy">', black = '<img src="img/pile.webp" alt="" loading="lazy">';
  $('scale').innerHTML = `<div>${leaf.repeat(9)}</div><div>${black.repeat(2)}</div><p>4.5 kg picked</p><p>1 kg dried</p>`;

  // Teas and parcel
  const teas = [
    { id: 'first', pic: 't1', bn: 'প্রথম', name: 'First flush', price: 16, on: [2, 3], when: 'Picked March and April', text: 'The first growth after winter. Light, grassy, a bit like green grapes.', c: '#3f8f4f' },
    { id: 'second', pic: 't2', bn: 'রোদ', name: 'Second flush', price: 18, on: [4, 5], when: 'Picked May and June', text: 'Hot days before the rain. Malty and round, the one we drink ourselves.', c: '#c4441f' },
    { id: 'rain', pic: 't3', bn: 'বৃষ্টি', name: 'Rain harvest', price: 11, on: [6, 7, 8], when: 'Picked July to September', text: 'Fast, wet growth. Dark and plain, made for milk and sugar.', c: '#1f6f86' },
    { id: 'autumn', pic: 't4', bn: 'শরৎ', name: 'Autumn', price: 15, on: [9, 10], when: 'Picked October and November', text: 'Slow growth again. Soft, coppery, with some honey in it.', c: '#8a4a7d' },
  ];
  const tin = t => `<div class="pic"><img src="img/${t.pic}.webp" alt="${t.name} tea leaves up close" loading="lazy"><b lang="bn">${t.bn}</b></div>`;
  $('tins').innerHTML = teas.map(t => `<li style="--c:${t.c}">${tin(t)}<h3>${t.name}</h3><p>${t.text}</p><div class="months" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i class="${t.on.includes(i) ? 'on' : ''}"></i>`).join('')}</div><p class="when">${t.when}</p><button class="btn" type="button" data-add="${t.id}">Add for $${t.price}</button></li>`).join('');

  const FREE = 45, SHIP = 6, cart = {};
  function draw() {
    const items = teas.filter(t => cart[t.id]), n = items.reduce((s, t) => s + cart[t.id], 0);
    const sub = items.reduce((s, t) => s + cart[t.id] * t.price, 0), ship = !n || sub >= FREE ? 0 : SHIP;
    $('count').textContent = n;
    $('lines').innerHTML = items.map(t => `<li><span>${t.name}</span><span class="qty"><button type="button" data-less="${t.id}" aria-label="One less ${t.name}">−</button><b>${cart[t.id]}</b><button type="button" data-add="${t.id}" aria-label="One more ${t.name}">+</button></span><em>$${cart[t.id] * t.price}</em></li>`).join('') + (n ? `<li><span>Postage</span><em>${ship ? '$' + ship : 'Free'}</em></li>` : '');
    $('ship').textContent = !n ? 'Nothing in it yet. Add some from the harvests above.' : ship ? `Add $${FREE - sub} more and postage is free.` : 'Postage is free on this one.';
    $('total').textContent = '$' + (sub + ship);
    $('send').disabled = !n; $('sent').textContent = '';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-add],[data-less]'); if (!b) return;
    const { add, less } = b.dataset, id = add || less;
    cart[id] = Math.max(0, Math.min(20, (cart[id] || 0) + (add ? 1 : -1)));
    const inCart = !!b.closest('#lines'); draw();
    // The list was redrawn, so give keyboard focus back
    if (inCart) (document.querySelector(`#lines [data-${add ? 'add' : 'less'}="${id}"]`) || $('teas').querySelector(`[data-add="${id}"]`)).focus({ preventScroll: true });
  });
  $('send').onclick = () => { $('sent').textContent = 'This is a demo, so no order was sent and nothing was charged.'; };
  draw();

  const by = ['this_josh', 'magictype', 'akss__', 'jobsavelsberg', 'charlesdeluvio', 'zeesha_clicks', 'erfanamiri', 'rk_root', 'molnj', 'abcdefghijklmnopqrstuvwxyz1234567899', 'color0911', 'dismilated', 'eskimograher'];
  $('credits').innerHTML = by.map(u => `<a href="https://unsplash.com/@${u}">${u}</a>`).join(', ') + '.';
}
