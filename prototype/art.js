/**
 * Художественный каталог ЭХО: рисунок для календарной даты 'MM-DD'.
 * Готов первый выпуск, 1–7 января. Для остальных дат forDate() честно отвечает fallback: true
 * и отдаёт «Тишину», рисунок 1 января.
 *
 * Правила правки:
 * - id даты не переносить: рисунок возвращается вместе с вопросом через год;
 * - рисунок, название и alt не намекают на вопрос дня (он закрыт до открытия карточки);
 * - только собственный SVG: без внешних ссылок, растров, шрифтов, текста и скриптов внутри;
 * - холст 900×675; карточка обрезает до 28 px с боков, слева вверху и справа внизу лежат подписи;
 * - svg: null — рисунок свёрстан прямо в index.html (оригинальная «Тишина»).
 *
 * Линии рисует код ниже. Случайность зерновая, поэтому результат всегда один и тот же.
 * Обычный скрипт, а не модуль: прототип открывается и без сборки.
 */
globalThis.ECHO_ART = (() => {
  const W = 900, H = 675;
  const n = v => Math.round(v * 10) / 10;
  // mulberry32: маленький генератор с зерном вместо Math.random
  const seeded = s => () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const times = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');
  const line = pts => 'M' + pts.map(p => n(p[0]) + ' ' + n(p[1])).join('L');
  const poly = pts => line(pts) + 'Z';
  // Замкнутая плавная линия через середины отрезков
  const blob = pts => {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const s = mid(pts[pts.length - 1], pts[0]);
    return `M${n(s[0])} ${n(s[1])}` + pts.map((p, i) => {
      const m = mid(p, pts[(i + 1) % pts.length]);
      return `Q${n(p[0])} ${n(p[1])} ${n(m[0])} ${n(m[1])}`;
    }).join('') + 'Z';
  };

  // Вырезанная бумага: неровный край и короткая тень от листа
  const cut = (id, { rough = 5, freq = .035, dx = 2, dy = 3, blur = 2.5, shade = .3, seed = 1 } = {}) =>
    `<filter id="${id}" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${seed}" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="${rough}" xChannelSelector="R" yChannelSelector="G" result="c"/><feDropShadow in="c" dx="${dx}" dy="${dy}" stdDeviation="${blur}" flood-color="#2a211c" flood-opacity="${shade}"/></filter>`;
  // Сухой мел: краска ложится только на выступы бумаги
  const chalk = (id, { freq = .5, gain = 3.4, cutoff = -1.25, seed = 1, rough = 4 } = {}) =>
    `<filter id="${id}" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="${seed}" result="t"/><feColorMatrix in="t" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${gain} 0 0 0 ${cutoff}" result="m"/><feDisplacementMap in="SourceGraphic" in2="t" scale="${rough}" result="d"/><feComposite in="d" in2="m" operator="in"/></filter>`;
  // Рельеф листа: боковой свет по шуму. Частоты разные, поэтому и бумага у рисунков разная
  const relief = (id, { freq, height = 1.6, angle = 225, seed = 1, octaves = 4 }) =>
    `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${octaves}" seed="${seed}"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0"/><feDiffuseLighting surfaceScale="${height}" diffuseConstant="1.18" lighting-color="#fffaf0"><feDistantLight azimuth="${angle}" elevation="58"/></feDiffuseLighting></filter>`;
  const sheet = (id, opacity = .8) => `<rect width="${W}" height="${H}" filter="url(#${id})" opacity="${opacity}" style="mix-blend-mode:multiply"/>`;
  const svg = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>${defs}</defs>${body}</svg>`;

  // II. Поля с высоты птичьего полёта: лоскуты бумаги и линии плуга
  function furrows() {
    const r = seeded(202);
    // вершины общие, поэтому между полями остаются ровные межи
    const fields = [
      ['#d8c8a6', '#a98f63', 12, 15, 40, [[-30, -30], [262, -30], [214, 168], [-30, 236]]],
      ['#8d9a86', '#5f6f60', 74, 11, -60, [[274, -30], [560, -30], [520, 128], [396, 214], [226, 170]]],
      ['#e9e2d2', '#c5b89d', -34, 19, 30, [[572, -30], [930, -30], [930, 96], [700, 172], [533, 130]]],
      ['#b4735a', '#874e3c', -8, 13, 70, [[-30, 249], [217, 180], [388, 225], [352, 372], [120, 436], [-30, 404]]],
      ['#cfa968', '#a17c40', 48, 14, -50, [[402, 226], [527, 140], [694, 184], [668, 330], [520, 402], [430, 462], [365, 376]]],
      ['#77645a', '#54443d', 8, 10, 40, [[706, 183], [930, 108], [930, 330], [812, 372], [680, 332]]],
      ['#ebe4d6', '#cabda4', 82, 17, -36, [[-30, 418], [118, 449], [176, 566], [130, 710], [-30, 710]]],
      ['#9cabac', '#70827f', 24, 12, 60, [[132, 446], [356, 384], [420, 470], [392, 710], [144, 710], [190, 566]]],
      ['#dccbac', '#b39a6c', -58, 15, 44, [[434, 474], [524, 410], [664, 346], [742, 520], [700, 710], [406, 710]]],
      ['#87906f', '#616b4d', -20, 12, -44, [[678, 344], [810, 385], [930, 343], [930, 710], [716, 710], [757, 520]]],
    ];
    const box = pts => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
    const clips = fields.map((f, i) => `<clipPath id="f${i}"><path d="${poly(f[5])}"/></clipPath>`).join('');
    const patches = fields.map(([fill, ink, angle, step, bend, pts], i) => {
      const [cx, cy] = box(pts);
      const rows = times(Math.ceil(620 / step), k => {
        const y = -310 + k * step + (r() - .5) * 2.4;
        return `M-330 ${n(y)}Q${n((r() - .5) * 60)} ${n(y + bend)} 330 ${n(y + (r() - .5) * 4)}`;
      });
      const bald = times(5, () => `<ellipse cx="${n(cx + (r() - .5) * 230)}" cy="${n(cy + (r() - .5) * 180)}" rx="${n(22 + r() * 46)}" ry="${n(7 + r() * 15)}" transform="rotate(${angle} ${n(cx)} ${n(cy)})"/>`);
      return `<g filter="url(#cut)"><path d="${poly(pts)}" fill="${fill}"/></g><g clip-path="url(#f${i})"><g fill="${i % 3 ? '#f3ecdc' : ink}" opacity=".2" filter="url(#chalk)">${bald}</g><path d="${rows}" transform="translate(${n(cx)} ${n(cy)}) rotate(${angle})" fill="none" stroke="${ink}" stroke-width="${i % 2 ? 2.2 : 3.4}" opacity=".72" filter="url(#pen)"/></g>`;
    }).join('');
    const creek = 'M-20 246C84 214 150 170 222 176S330 236 392 218 470 134 530 134 640 184 700 178 850 122 930 98';
    // роща вдоль ручья: крона, свет сверху слева, тень вниз вправо
    const along = [[36, 232], [58, 219], [84, 224], [104, 205], [128, 203], [246, 190], [268, 187], [282, 204], [306, 214], [414, 199], [430, 186], [452, 176], [446, 160], [596, 166], [620, 158], [642, 180], [664, 166], [760, 168], [780, 150], [806, 153], [852, 136]];
    const crowns = along.map(([x, y], i) => ({ x, y, s: 8 + r() * 9, c: ['#33483b', '#46583f', '#5b6848', '#2f4240'][i % 4] }));
    const copse = times(26, () => {
      const a = r() * 6.3, d = Math.sqrt(r()) * 54, s = 8 + r() * 9, x = 590 + Math.cos(a) * d * 1.35, y = 556 + Math.sin(a) * d;
      crowns.push({ x, y, s, c: ['#33483b', '#46583f', '#6d5a3c', '#2f4240'][Math.floor(r() * 4)] });
      return '';
    });
    return svg(
      clips + cut('cut', { rough: 5, seed: 4, shade: .34 }) + cut('tree', { rough: 6, freq: .09, dx: 0, dy: 0, blur: .5, shade: .2, seed: 8 })
      + chalk('chalk', { freq: .32, seed: 6 }) + chalk('pen', { freq: .8, gain: 4, cutoff: -1.2, rough: 3, seed: 9 }) + relief('relief', { freq: '.16 .24', height: 1.5, seed: 5 }),
      `<rect width="900" height="675" fill="#f0e9da"/>${patches}<path d="${creek}" fill="none" stroke="#e9e1cf" stroke-width="23" filter="url(#cut)"/><path d="${creek}" fill="none" stroke="#53706f" stroke-width="11" filter="url(#tree)"/>`
      + `<path d="M126 -20C150 130 60 260 122 440S196 580 134 700" fill="none" stroke="#f3ecdd" stroke-width="9" filter="url(#tree)"/><path d="M122 -20C146 130 56 260 118 440S192 580 130 700M130 -20C154 130 64 260 126 440S200 580 138 700" fill="none" stroke="#a08a69" stroke-width="1.3" opacity=".7"/>${copse}`
      + `<g fill="#241f1c" opacity=".36" filter="url(#tree)">${crowns.map(c => `<ellipse cx="${n(c.x + c.s * 1.1)}" cy="${n(c.y + c.s)}" rx="${n(c.s * 1.5)}" ry="${n(c.s * .8)}" transform="rotate(38 ${n(c.x + c.s)} ${n(c.y + c.s)})"/>`).join('')}</g>`
      + `<g filter="url(#tree)">${crowns.map(c => `<circle cx="${n(c.x)}" cy="${n(c.y)}" r="${n(c.s)}" fill="${c.c}"/><circle cx="${n(c.x - c.s * .28)}" cy="${n(c.y - c.s * .3)}" r="${n(c.s * .5)}" fill="#a3a77c" opacity=".5"/>`).join('')}</g>${sheet('relief', .7)}`);
  }

  // III. Тростник в тумане: одни вертикали, верх и низ уходят за край листа
  function reeds() {
    const r = seeded(303);
    const blade = (x, base, top, lean, w, fill) => {
      const tx = x + lean, my = (base + top) / 2;
      return `<path d="M${n(x - w)} ${n(base)}Q${n(x - w + lean * .1)} ${n(my)} ${n(tx)} ${n(top)}Q${n(x + w + lean * .3)} ${n(my)} ${n(x + w)} ${n(base)}Z" fill="${fill}"/>`;
    };
    // надломленный лист: поднимается и падает под собственным весом
    const bent = (x, base, top, reach, w, fill) => `<path d="M${n(x)} ${n(base)}Q${n(x + reach * .04)} ${n(top + 60)} ${n(x + reach * .4)} ${n(top)}Q${n(x + reach * .75)} ${n(top - 14)} ${n(x + reach)} ${n(top + 92)}Q${n(x + reach * .7)} ${n(top + 10)} ${n(x + reach * .42)} ${n(top + w * 1.6)}Q${n(x + reach * .12 + w)} ${n(top + 90)} ${n(x + w)} ${n(base)}Z" fill="${fill}"/>`;
    const head = (x, y, len, w, lean, fill, lit) => `<g transform="rotate(${n(lean)} ${n(x)} ${n(y)})"><path d="M${n(x)} ${n(y - len * .5 - 46)}V${n(y - len * .5)}" stroke="${fill}" stroke-width="${n(w * .22)}"/><rect x="${n(x - w / 2)}" y="${n(y - len / 2)}" width="${n(w)}" height="${n(len)}" rx="${n(w / 2)}" fill="${fill}"/><path d="M${n(x - w * .2)} ${n(y - len * .4)}V${n(y + len * .36)}" stroke="${lit}" stroke-width="${n(w * .2)}" stroke-linecap="round" opacity=".6"/></g>`;
    const far = times(46, i => blade(i * 20.5 + r() * 14 - 10, 480 + r() * 12, 150 + r() * 190, (r() - .5) * 40, 1.8 + r() * 1.6, ['#b7aba3', '#ab9f98', '#beb2a6'][i % 3]));
    const mid = times(30, i => {
      const x = i * 31 + r() * 22 - 10, lean = (r() - .5) * 60, top = 40 + r() * 220;
      return blade(x, 560 + r() * 18, top, lean, 2.8 + r() * 2.4, ['#a58a62', '#8e7c60', '#b69c70', '#7c7462'][i % 4]);
    });
    const stems = [[118, 214, 104, 25, -2.5], [196, 318, 84, 21, 2], [344, 240, 112, 27, 1.5], [612, 262, 100, 25, -1.5], [688, 146, 118, 29, 2.8], [806, 336, 86, 22, -3]];
    const front = stems.map(([x, y, len, w, lean], i) => `<path d="M${x} ${y}Q${n(x - lean * 5)} 480 ${n(x - lean * 9)} 720" fill="none" stroke="#4c4334" stroke-width="${n(w * .27)}"/>${head(x, y, len, w, lean, i % 2 ? '#57382c' : '#6d4532', '#b27a55')}`).join('');
    const leaves = [[52, -40, 70, 7], [92, 70, -70, 8], [168, -60, 40, 6], [236, 120, 96, 8], [300, -50, -46, 7], [372, 40, 60, 7], [566, 30, -90, 8], [640, -60, 30, 7], [724, 60, 86, 8], [774, -40, -40, 6], [850, 90, -96, 8]]
      .map(([x, top, lean, w], i) => blade(x, 740, top, lean, w, ['#5f6048', '#4a4f40', '#7a6a45'][i % 3])).join('');
    const falls = bent(262, 740, 262, 188, 9, '#6c6646') + bent(742, 740, 330, -176, 9, '#545741') + bent(60, 740, 402, 126, 8, '#7d6b45');
    const glints = times(44, () => {
      const y = 500 + Math.pow(r(), 1.3) * 170, w = 18 + r() * 90, x = r() * 900;
      return `M${n(x)} ${n(y)}q${n(w / 2)} ${n((r() - .5) * 5)} ${n(w)} 0`;
    });
    const mirrored = times(34, i => {
      const x = i * 27 + r() * 16;
      return `M${n(x)} 486q${n((r() - .5) * 12)} 22 ${n((r() - .5) * 8)} 46t${n((r() - .5) * 10)} ${n(30 + r() * 60)}`;
    });
    return svg(
      cut('cut', { rough: 4, freq: .02, dx: 3, dy: 1, blur: 4, shade: .28, seed: 12 }) + cut('soft', { rough: 9, freq: .012, dx: 0, dy: -1, blur: 5, shade: .1, seed: 3 })
      + chalk('mist', { freq: '.012 .16', gain: 3, cutoff: -1.2, rough: 14, seed: 7 }) + chalk('dry', { freq: .7, gain: 4, cutoff: -1.35, rough: 3, seed: 2 }) + relief('relief', { freq: '.34 .05', height: .9, angle: 180, seed: 11, octaves: 3 }),
      `<rect width="900" height="675" fill="#d9cdc2"/><g filter="url(#soft)"><path d="M-20 118Q230 84 470 126T930 96V700H-20Z" fill="#d3c1b7"/><path d="M-20 236Q180 268 420 230T930 250V700H-20Z" fill="#c9b8b0"/><path d="M-20 372Q260 346 520 380T930 362V700H-20Z" fill="#bdb0aa"/></g>`
      + `<g filter="url(#dry)">${far}</g><path d="M-20 484Q220 474 460 486T930 480V700H-20Z" fill="#8f9793" filter="url(#soft)"/><path d="${mirrored}" fill="none" stroke="#6f7470" stroke-width="3" opacity=".6" filter="url(#dry)"/><path d="${glints}" fill="none" stroke="#ded2c4" stroke-width="2.4" stroke-linecap="round" opacity=".8" filter="url(#dry)"/>`
      + `<g filter="url(#cut)">${mid}</g><path d="M-20 330H930V470H-20Z" fill="#e4d9cd" opacity=".55" filter="url(#mist)"/><g filter="url(#cut)">${leaves}${falls}</g><g filter="url(#cut)">${front}</g>${sheet('relief', .7)}`);
  }

  // IV. Кувшин: крупный тёмный натюрморт, предмет обрезан краем листа
  function jug() {
    const r = seeded(404);
    const body = 'M566 -30C560 30 540 78 494 128 424 204 392 286 398 372 404 470 470 540 588 548 716 552 800 486 812 384 822 284 784 196 722 128 688 88 676 40 676 -30Z';
    const hatch = (x, y, w, h, count, tilt) => times(count, () => {
      const px = x + r() * w, py = y + r() * h, l = 16 + r() * 34;
      return `M${n(px)} ${n(py)}l${n(l * tilt)} ${n(l)}`;
    });
    const walnut = (x, y, s, turn) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})"><path d="M-40 4C-42-22-20-36 2-36S42-20 41 4 20 34 0 34-38 26-40 4Z" fill="#a97b51"/><path d="M-40 4C-38 26-20 34 0 34S40 28 41 4C24 20-20 22-40 4Z" fill="#7a523a"/><path d="M-41 2Q-2-14 41 2M-26-22q12 6 8 16m14-26q-2 12 8 18m12-14q-4 8 2 14m-44 26q8-6 16-2m12 10q4-10 16-10" fill="none" stroke="#5c3a2a" stroke-width="3" stroke-linecap="round"/><path d="M-22-20q12-10 24-9" fill="none" stroke="#dcb283" stroke-width="4" stroke-linecap="round"/></g>`;
    return svg(
      `<clipPath id="jug"><path d="${body}"/></clipPath><clipPath id="bowl"><path d="M96 414C100 510 168 566 262 566S424 510 428 414Z"/></clipPath>`
      + cut('cut', { rough: 5, seed: 21, dx: 4, dy: 5, blur: 5, shade: .42 }) + cut('flat', { rough: 7, freq: .02, seed: 5, shade: 0, blur: 0, dx: 0, dy: 0 })
      + chalk('chalk', { freq: '.18 .32', gain: 3.6, cutoff: -1.45, rough: 8, seed: 14 }) + chalk('dry', { freq: .55, gain: 4, cutoff: -1.6, rough: 5, seed: 31 }) + relief('relief', { freq: '.3 .24', height: 1.5, angle: 200, seed: 17, octaves: 3 }),
      `<rect width="900" height="675" fill="#5d4a4d"/><g filter="url(#chalk)"><path d="M-10 -10H420L300 430H-10Z" fill="#8a6b65"/><path d="M-10 60H250L120 430H-10Z" fill="#a98374" opacity=".7"/><path d="M760-10H910V430H820Z" fill="#43363c"/></g><path d="${hatch(20, 0, 820, 390, 210, -.55)}" stroke="#c09a87" stroke-width="2" opacity=".28" fill="none" filter="url(#dry)"/>`
      + `<path d="M-20 432 930 408V700H-20Z" fill="#c98f6c" filter="url(#cut)"/><path d="M-20 556 930 508V700H-20Z" fill="#b87a5b" filter="url(#flat)"/><path d="${times(30, () => `M${n(r() * 860)} ${n(450 + r() * 210)}l${n(50 + r() * 150)} ${n(-3 - r() * 5)}`)}" stroke="#ecc09a" stroke-width="2.4" opacity=".5" fill="none" filter="url(#dry)"/>`
      + `<path d="M470 520C600 470 780 470 930 498V592C780 604 560 600 470 520Z" fill="#4b3335" opacity=".72" filter="url(#flat)"/><path d="M200 540C300 516 420 520 520 552 470 598 260 606 200 540Z" fill="#4b3335" opacity=".66" filter="url(#flat)"/>`
      // ручка, корпус и четыре плоские тени вместо градиента
      + `<path d="M664 60C780 34 880 96 872 208 866 288 826 336 790 356L782 318C816 292 836 254 836 206 838 126 760 88 690 110Z" fill="#2c3b40" filter="url(#cut)"/><path d="M700 66C790 56 862 116 856 208" fill="none" stroke="#7d9190" stroke-width="7" opacity=".6" filter="url(#dry)"/><path d="${body}" fill="#3f5457" filter="url(#cut)"/><g clip-path="url(#jug)"><g filter="url(#flat)"><path d="M690-30C690 80 744 160 742 300S676 520 560 560H840V-30Z" fill="#2e3f45"/><path d="M790 160C800 320 770 460 660 560H840V120Z" fill="#23303a"/><path d="M560-30C560 60 500 120 456 190 420 260 410 330 418 410L470 470C450 360 470 260 530 180 580 110 596 40 596-30Z" fill="#64797a"/></g><path d="M540 20C530 90 470 150 446 226M452 250C438 300 438 350 446 392" fill="none" stroke="#c9cfc2" stroke-width="16" stroke-linecap="round" opacity=".75" filter="url(#dry)"/>`
      + `<path d="M380 420C420 400 440 452 474 436S520 470 556 452 610 484 650 460 700 474 736 444 790 430 830 402V580H380Z" fill="#a9674c" filter="url(#cut)"/><path d="M650 480C720 470 780 440 830 402V580H540C600 560 640 520 650 480Z" fill="#74412f" opacity=".85" filter="url(#flat)"/><path d="${hatch(420, 455, 200, 70, 46, .3)}" stroke="#e0a582" stroke-width="2.4" opacity=".6" fill="none" filter="url(#dry)"/><path d="M400 298Q600 342 822 290M398 318Q600 362 824 308" fill="none" stroke="#1f2b31" stroke-width="3" opacity=".55"/></g>`
      // миска
      + `<ellipse cx="262" cy="414" rx="166" ry="36" fill="#8b7a66" filter="url(#cut)"/><g filter="url(#cut)">${walnut(206, 396, .98, -14)}${walnut(296, 392, 1.08, 20)}</g><path d="M96 414C100 510 168 566 262 566S424 510 428 414C410 462 116 462 96 414Z" fill="#e3d3b9" filter="url(#cut)"/><g clip-path="url(#bowl)"><path d="M428 400C420 500 340 560 232 572H440Z" fill="#b39a80" filter="url(#flat)"/><path d="M430 440C404 520 350 556 290 572H440Z" fill="#8c7364" filter="url(#flat)"/><path d="M106 470Q250 512 424 462" fill="none" stroke="#5a7274" stroke-width="7" filter="url(#dry)"/><path d="M110 488Q250 528 416 480" fill="none" stroke="#5a7274" stroke-width="2.5" opacity=".8"/></g><g filter="url(#cut)">${walnut(478, 590, .92, -32)}</g>${sheet('relief', .82)}`);
  }

  // V. Агат: срез камня во весь лист, рисунок держится на неровных слоях
  function agate() {
    const r = seeded(505);
    const cx = 540, cy = 318;
    const waves = [[2, .11, .6], [3, .085, 2.1], [5, .05, 4.4], [7, .028, 1.2], [11, .014, 3.3]];
    const ring = (radius, calm) => blob(Array.from({ length: 64 }, (_, i) => {
      const a = i / 64 * Math.PI * 2;
      const k = 1 + waves.reduce((s, [f, amp, ph]) => s + Math.sin(a * f + ph + radius * .0022 * f) * amp, 0) * calm;
      return [cx + Math.cos(a) * radius * 1.3 * k, cy + Math.sin(a) * radius * k];
    }));
    // [радиус, цвет]: широкие слои чередуются с тонкими, шаг намеренно неровный
    const bands = [[424, '#6b4a3d'], [408, '#a76a4c'], [396, '#c98d68'], [381, '#8a5442'], [374, '#e2cdb2'], [352, '#cdb79d'], [346, '#f0e6d5'], [330, '#8d9da0'], [322, '#b9c2be'], [300, '#6d8087'], [294, '#d9d9cf'], [285, '#7f9196'], [262, '#4b5f69'], [256, '#a7b2b0'], [250, '#5b707a'], [228, '#e8dfcf'], [221, '#c4896a'], [214, '#efe3cf'], [196, '#93a2a4'], [189, '#dfdcd0'], [176, '#73868c'], [158, '#3f515c'], [152, '#c7cbc4'], [140, '#f1e8d9']];
    const rough = [[-40, 40], [70, -40], [330, -60], [640, -50], [960, -40], [960, 720], [560, 730], [230, 700], [60, 620], [-6, 470], [-34, 250]];
    const hair = times(24, i => `<path d="${ring(148 + i * 11.4 + r() * 5, .97 + i * .001)}" stroke-width="${n(.6 + r() * 1.3)}" stroke-dasharray="${n(60 + r() * 260)} ${n(10 + r() * 60)} ${n(20 + r() * 90)} ${n(6 + r() * 40)}"/>`);
    // друза в середине: гранёные кристаллы разной длины, крайние ложатся первыми
    const crystals = Array.from({ length: 104 }, () => {
      const a = r() * Math.PI * 2, d = 20 + Math.sqrt(r()) * 112;
      return { a, d, len: 26 + r() * 46, w: 9 + r() * 13, tone: Math.floor(r() * 4) };
    }).sort((p, q) => q.d - p.d);
    const druse = crystals.map(({ a, d, len, w, tone }) => {
      const x = cx + Math.cos(a) * d * 1.22, y = cy + Math.sin(a) * d * .88;
      const [lit, mid, dark] = [['#f2eee3', '#c3ccca', '#82949a'], ['#dfe2dc', '#a3b2b4', '#62777f'], ['#e9d8c8', '#c0a798', '#7f6c68'], ['#cfd7d6', '#8b9ea4', '#4d626c']][tone];
      const t = a * 180 / Math.PI + 90 + (tone - 1.5) * 16;
      return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(t)})"><path d="${poly([[-w, -len * .4], [-w * .3, -len * .5], [-w * .2, len * .28], [0, len * .62], [-w, len * .2]])}" fill="${lit}"/><path d="${poly([[-w * .3, -len * .5], [w * .5, -len * .5], [w * .45, len * .24], [0, len * .62], [-w * .2, len * .28]])}" fill="${mid}"/><path d="${poly([[w * .5, -len * .5], [w, -len * .38], [w, len * .16], [0, len * .62], [w * .45, len * .24]])}" fill="${dark}"/></g>`;
    }).join('');
    return svg(
      `<clipPath id="heart"><path d="${ring(131, 1)}"/></clipPath>` + cut('cut', { rough: 7, freq: .022, dx: 1, dy: 2, blur: 1.6, shade: .24, seed: 6 }) + cut('rind', { rough: 26, freq: .03, dx: 8, dy: 9, blur: 8, shade: .4, seed: 13 }) + cut('gem', { rough: 3, seed: 2, dx: 1, dy: 1, blur: 1, shade: .3 })
      + chalk('dry', { freq: .45, gain: 4, cutoff: -1.6, rough: 5, seed: 19 }) + chalk('cloud', { freq: .02, gain: 4, cutoff: -1.9, rough: 30, seed: 23 }) + relief('relief', { freq: .55, height: 1.3, angle: 240, seed: 29, octaves: 3 }),
      `<rect width="900" height="675" fill="#e8dfce"/><path d="${blob(rough)}" fill="#4a3a35" filter="url(#rind)"/><path d="${ring(440, 1)}" fill="#7d5a49" filter="url(#rind)"/><g filter="url(#cut)">${bands.map(([rad, fill]) => `<path d="${ring(rad, 1)}" fill="${fill}"/>`).join('')}</g>`
      + `<g fill="#f4ecdf" opacity=".15" filter="url(#cloud)"><path d="${ring(372, 1)}"/></g><g fill="none" stroke="#33434b" opacity=".5" filter="url(#dry)">${hair}</g><path d="${ring(134, 1)}" fill="#3a4a54" filter="url(#cut)"/><g clip-path="url(#heart)"><g filter="url(#gem)">${druse}</g></g>${sheet('relief', .8)}`);
  }

  // VI. Ельник: крутой склон по диагонали и длинные синие тени
  function spruces() {
    const r = seeded(606);
    const slope = x => 214 + x * .30 + Math.sin(x * .008) * 16;
    const tree = (x, base, h, ink) => {
      const tiers = Math.round(6 + h / 42), left = [], right = [], caps = [];
      const lean = (r() - .5) * h * .03;
      for (let i = 0; i <= tiers; i++) {
        const t = i / tiers, y = base - h + h * .95 * t, half = (4 + h * .2 * Math.pow(t, .86)) * (.84 + r() * .3), ax = x + lean * (1 - t);
        const droop = h * .035;
        left.push([ax - half * .42, y], [ax - half, y + droop + r() * 4]);
        right.push([ax + half * .42, y], [ax + half * (.86 + r() * .2), y + droop + r() * 4]);
        if (i > 0 && r() > .22) caps.push(`M${n(ax - half * .92)} ${n(y + droop - 2)}Q${n(ax - half * .4)} ${n(y - h * .012)} ${n(ax - half * .05)} ${n(y + r() * 4)}L${n(ax - half * .3)} ${n(y + droop * .9)}Z`);
      }
      return { x, base, h, body: `<path d="${poly([[x + lean, base - h - 10], ...right, ...left.reverse()])}" fill="${ink}"/><path d="M${n(x)} ${n(base - h * .06)}v${n(h * .08)}" stroke="#4b3a33" stroke-width="${n(h * .03)}"/>`, caps: `<path d="${caps.join('')}"/>` };
    };
    const inks = ['#2b3f3c', '#364b43', '#22343a', '#425446'];
    const far = Array.from({ length: 26 }, (_, i) => { const x = 330 + i * 24 + r() * 12; return tree(x, 246 + (x - 330) * .1 + r() * 8, 34 + r() * 36, '#8b9a9a'); });
    const wood = Array.from({ length: 17 }, (_, i) => { const x = -14 + i * 23 + r() * 14; return tree(x, slope(x) + 16 + r() * 34, 190 + r() * 120 - i * 5, inks[i % 4]); });
    const near = [[96, 452, 262], [196, 500, 196], [32, 520, 214], [470, 432, 150], [520, 448, 104], [676, 520, 172], [838, 598, 118]].map(([x, b, h], i) => tree(x, b, h, inks[(i + 2) % 4]));
    const shadow = t => `<path d="M${n(t.x - 5)} ${n(t.base)}L${n(t.x + t.h * .62)} ${n(t.base + t.h * .5)}L${n(t.x + t.h * 1.06)} ${n(t.base + t.h * .66)}L${n(t.x + t.h * .78)} ${n(t.base + t.h * .4)}L${n(t.x + 7)} ${n(t.base - 2)}Z"/>`;
    const drift = times(48, () => {
      const x = r() * 900, y = slope(x) + 40 + r() * 330, w = 40 + r() * 130;
      return `M${n(x)} ${n(y)}q${n(w * .5)} ${n(w * .06)} ${n(w)} ${n(w * .3)}`;
    });
    const edge = Array.from({ length: 20 }, (_, i) => [i * 50 - 25, slope(i * 50 - 25)]);
    return svg(
      cut('cut', { rough: 5, freq: .05, dx: 2, dy: 2, blur: 2, shade: .3, seed: 33 }) + cut('snow', { rough: 10, freq: .012, dx: 0, dy: -3, blur: 5, shade: .2, seed: 9 }) + cut('blue', { rough: 9, freq: .04, dx: 0, dy: 0, blur: 0, shade: 0, seed: 15 })
      + chalk('dry', { freq: .6, gain: 4, cutoff: -1.5, rough: 4, seed: 27 }) + chalk('sky', { freq: '.02 .12', gain: 3.4, cutoff: -1.5, rough: 18, seed: 41 }) + relief('relief', { freq: '.05 .07', height: .85, angle: 215, seed: 37, octaves: 5 }),
      `<rect width="900" height="675" fill="#dcc0ae"/><g filter="url(#sky)"><path d="M-10 -10H910V84H-10Z" fill="#b9a9ab"/><path d="M200 120H910V196H200Z" fill="#ecd9c6"/></g><path d="M280 262C400 236 520 214 640 226S840 196 930 210V420H280Z" fill="#c3bcbc" filter="url(#snow)"/><g filter="url(#blue)" opacity=".85">${far.map(t => t.body).join('')}</g><path d="M300 300C480 286 640 330 930 316V560H300Z" fill="#d9d6d2" filter="url(#snow)"/>`
      + `<path d="${line([...edge, [930, 720], [-40, 720]])}Z" fill="#f0ebe2" filter="url(#snow)"/><g fill="#8fa3b4" opacity=".62" filter="url(#blue)">${wood.map(shadow).join('')}</g><g filter="url(#cut)">${wood.map(t => t.body).join('')}</g><g fill="#eef0ec" opacity=".85" filter="url(#dry)">${wood.map(t => t.caps).join('')}</g>`
      + `<path d="M-30 566C160 520 330 560 520 610S800 660 930 652V720H-30Z" fill="#e2e0dc" filter="url(#snow)"/><g fill="#7d94a8" opacity=".62" filter="url(#blue)">${near.map(shadow).join('')}</g><path d="${drift}" fill="none" stroke="#a9b6c0" stroke-width="2.6" stroke-linecap="round" opacity=".75" filter="url(#dry)"/><g filter="url(#cut)">${near.map(t => t.body).join('')}</g><g fill="#f6f3ec" opacity=".9" filter="url(#dry)">${near.map(t => t.caps).join('')}</g>${sheet('relief', .78)}`);
  }

  // VII. Айва: стол сверху, полосатый лён по диагонали и тарелка, срезанная краем
  function quince() {
    const r = seeded(707);
    const fruit = 'M-8-88C22-100 40-84 62-74 92-58 100-22 96 10 92 52 62 88 18 92-28 98-74 78-90 38-104 0-92-46-62-68-44-82-26-82-8-88Z';
    const whole = (x, y, s, turn, id) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})"><path d="${fruit}" fill="#d2a544" filter="url(#cut)"/><g clip-path="url(#q)"><g transform="rotate(${-turn})"><path d="M120-60C80 40 10 90-110 74V130H130Z" fill="#a97b33" filter="url(#flat)"/><path d="M130 0C96 70 40 104-40 104V130H130Z" fill="#7f5c30" opacity=".8" filter="url(#flat)"/><path d="M-70-40C-50-76-10-84 26-70-10-54-40-20-58 22-78 6-82-16-70-40Z" fill="#ebcf7f" filter="url(#flat)"/></g><path d="${times(70, () => `M${n((r() - .5) * 170)} ${n((r() - .5) * 170)}l${n(3 + r() * 7)} ${n(-2 + r() * 5)}`)}" stroke="#f3e3ae" stroke-width="2" opacity=".5" fill="none"/></g><g transform="translate(${id ? 14 : -6} ${id ? -30 : 8})"><path d="M0-20 8-6 22-8 12 4 18 18 3 12-10 22-9 6-22-1-7-6Z" fill="#6b5230"/><circle r="5" fill="#35281d"/></g></g>`;
    const leaf = (x, y, s, turn, a, b) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})"><path d="M0 0C24-44 84-56 140-8 92 36 34 38 0 0Z" fill="${a}" filter="url(#cut)"/><path d="M0 0C50 2 96-2 140-8 92 36 34 38 0 0Z" fill="${b}"/><path d="M0 0Q70 4 140-8M28 0q10-18 26-26M56 1q12-20 30-28M84-1q10-14 22-19M34 3q14 10 26 20M64 2q12 10 24 16" fill="none" stroke="#dcd6ae" stroke-width="2.2" stroke-linecap="round" opacity=".7"/></g>`;
    // полосы льна: ширина ходит, ткань не типографская
    const stripes = times(9, i => {
      const x = 40 + i * 62;
      return `<path d="M${x} -40Q${n(x + (r() - .5) * 26)} 300 ${n(x + (r() - .5) * 14)} 860" stroke-width="${i % 3 === 1 ? 20 : 6}"/>`;
    });
    const weave = times(120, () => `M${n(r() * 580)} ${n(r() * 820)}h${n(20 + r() * 70)}`);
    const fleck = times(60, () => { const a = r() * 6.3, d = Math.sqrt(r()) * 258; return `<circle cx="${n(590 + Math.cos(a) * d)}" cy="${n(352 + Math.sin(a) * d)}" r="${n(1 + r() * 2.6)}"/>`; });
    return svg(
      `<clipPath id="q"><path d="${fruit}"/></clipPath><clipPath id="cloth"><path d="M0-30H570L584 860H-14Z"/></clipPath>`
      + cut('cut', { rough: 5, freq: .03, dx: 5, dy: 6, blur: 5, shade: .36, seed: 44 }) + cut('flat', { rough: 9, freq: .03, dx: 0, dy: 0, blur: 0, shade: 0, seed: 8 })
      + chalk('dry', { freq: .6, gain: 4, cutoff: -1.5, rough: 4, seed: 51 }) + chalk('wood', { freq: '.006 .2', gain: 4, cutoff: -1.75, rough: 10, seed: 57 }) + relief('relief', { freq: '.42 .4', height: 1.5, angle: 225, seed: 61, octaves: 2 }),
      `<rect width="900" height="675" fill="#6f7f80"/><rect width="900" height="675" fill="#a2afab" opacity=".6" filter="url(#wood)"/><path d="M-10 214 910 190M-10 470 910 452" stroke="#445355" stroke-width="4" opacity=".7" filter="url(#flat)"/>`
      // лён
      + `<g transform="rotate(24 300 300) translate(-10 -110)"><path d="M0-30H570L584 860H-14Z" fill="#ece3d1" filter="url(#cut)"/><g clip-path="url(#cloth)"><g fill="none" stroke="#a8604a" opacity=".82" filter="url(#dry)">${stripes}</g><path d="${weave}" stroke="#c9bb9f" stroke-width="1.6" fill="none" opacity=".7"/><path d="M-20 250C160 214 330 300 600 236V300C330 352 170 268-20 306Z" fill="#b8a88f" opacity=".5" filter="url(#flat)"/><path d="M-20 250C160 214 330 300 600 236" fill="none" stroke="#fbf5e8" stroke-width="7" opacity=".8" filter="url(#dry)"/><path d="M210-30C240 200 180 420 260 860H320C250 460 300 200 262-30Z" fill="#b8a88f" opacity=".36" filter="url(#flat)"/></g></g>`
      // тарелка
      + `<ellipse cx="626" cy="396" rx="292" ry="280" fill="#2d2f30" opacity=".34" filter="url(#flat)"/><circle cx="590" cy="352" r="282" fill="#d9d5c6" filter="url(#cut)"/><path d="M590 70A282 282 0 0 1 590 634 292 292 0 0 0 590 70Z" fill="#bab7a9" opacity=".7" filter="url(#flat)"/><circle cx="590" cy="352" r="268" fill="none" stroke="#53696c" stroke-width="7" filter="url(#dry)"/><circle cx="590" cy="352" r="206" fill="#cbc8ba" filter="url(#flat)"/><path d="M424 236A206 206 0 0 1 724 200 214 214 0 0 0 424 236Z" fill="#9a998e" opacity=".75" filter="url(#flat)"/><g fill="#6b5c4b" opacity=".55">${fleck}</g>`
      // тени плодов, ветка, айва
      + `<g fill="#39332c" opacity=".42" filter="url(#flat)"><ellipse cx="560" cy="322" rx="112" ry="84" transform="rotate(38 560 322)"/><ellipse cx="722" cy="442" rx="118" ry="84" transform="rotate(38 722 442)"/><ellipse cx="536" cy="528" rx="112" ry="72" transform="rotate(24 536 528)"/><ellipse cx="232" cy="586" rx="104" ry="70" transform="rotate(36 232 586)"/></g><path d="M470 250C430 190 372 156 290 138" fill="none" stroke="#5a4633" stroke-width="11" stroke-linecap="round" filter="url(#cut)"/>${leaf(394, 178, .98, -108, '#7e8a5c', '#5d6c48')}${leaf(330, 152, 1.08, 158, '#6b7a52', '#4b5c42')}${leaf(424, 206, .82, 96, '#8f955f', '#6d7549')}`
      + `${whole(516, 280, 1.04, -20, 0)}${whole(676, 398, 1.12, 34, 1)}${whole(196, 544, .98, 74, 1)}`
      // разрез: кожица, мякоть, сердцевина с косточками
      + `<g transform="translate(500 500) rotate(-12) scale(.98)"><path d="${fruit}" fill="#c0923b" filter="url(#cut)"/><path d="${fruit}" transform="scale(.93)" fill="#f0e0b4"/><path d="M0-52C30-46 46-18 40 12S14 52-6 50-46 26-42-4-24-56 0-52Z" fill="#dfc389" filter="url(#flat)"/><g fill="#5a3525"><path d="M0-8C9-14 10-30 0-38-10-30-9-14 0-8Z"/><path d="M0-8C9-14 10-30 0-38-10-30-9-14 0-8Z" transform="rotate(72)"/><path d="M0-8C9-14 10-30 0-38-10-30-9-14 0-8Z" transform="rotate(144)"/><path d="M0-8C9-14 10-30 0-38-10-30-9-14 0-8Z" transform="rotate(216)"/><path d="M0-8C9-14 10-30 0-38-10-30-9-14 0-8Z" transform="rotate(288)"/></g><path d="M-66-30Q-70 20-40 58M62-40Q78 6 52 50" fill="none" stroke="#c9a868" stroke-width="3" opacity=".8" filter="url(#dry)"/></g>${sheet('relief', .8)}`);
  }

  const credit = 'Рисунок ЭХО, 2027';
  const items = Object.freeze([
    ['01-01', 'I', 'Тишина', 'Солнце над тихой водой, волны и горы на горизонте', null],
    ['01-02', 'II', 'Борозды', 'Поля с высоты: бумажные лоскуты охры, терракоты и серой зелени в линиях пашни, между ними ручей с кустами', furrows()],
    ['01-03', 'III', 'Тростник', 'Высокие стебли рогоза и длинные листья в сером тумане, за ними светлая вода', reeds()],
    ['01-04', 'IV', 'Кувшин', 'Глиняный кувшин в тёмно-синей глазури с голым рыжим низом, рядом светлая миска и грецкие орехи', jug()],
    ['01-05', 'V', 'Агат', 'Срез агата крупным планом: неровные слои кремового, ржавого и серо-синего вокруг кристаллов', agate()],
    ['01-06', 'VI', 'Ельник', 'Тёмные ели на заснеженном склоне, длинные синие тени тянутся вниз по диагонали', spruces()],
    ['01-07', 'VII', 'Айва', 'Стол сверху: жёлтая айва на светлой тарелке, один плод разрезан, рядом ветка и полосатый лён', quince()],
  ].map(([id, number, title, alt, svg]) => Object.freeze({ id, number, title, alt, credit, svg })));
  const byDate = new Map(items.map(item => [item.id, item]));
  const forDate = id => ({ art: byDate.get(id) || items[0], fallback: !byDate.has(id) });
  return Object.freeze({ items, forDate });
})();
