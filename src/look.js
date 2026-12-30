// The look of every page here: the colours, the grid and the pixel letters are those of gel.flisk.si.
export const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The pixel letters are GEL's file, at one commit, so nothing is copied here.
const CSS = `@font-face{font-family:Handjet;src:url(https://raw.githubusercontent.com/flisk-sh/gel/ad4ab189d0234542ebc16a4559298b046ad6f2b5/site/public/assets/handjet.woff2) format("woff2");font-weight:100 900;font-display:swap}
:root{color-scheme:light dark;--paper:light-dark(#fcfbf8,#10110f);--alt:light-dark(#f4f3ee,#161815);--card:light-dark(#fff,#1c1f1b);--ink:light-dark(#12130f,#f2f2ea);--dim:light-dark(#5b5e54,#a9aca0);--line:light-dark(#e3e1d8,#2b2e29);--edge:light-dark(#8d8f84,#6d7167);--dot:light-dark(#d9d6cb,#2c302a);--acc:light-dark(#166534,#6ee7a0);--warn:light-dark(#854d0e,#facc6b);--mono:"JetBrains Mono",ui-monospace,Menlo,monospace;--pad:clamp(20px,5.6vw,72px)}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;scroll-padding-top:80px}
body{margin:0;background:var(--paper);color:var(--ink);font:400 16px/1.5 "Flisk Sans",system-ui,sans-serif;letter-spacing:normal;-webkit-font-smoothing:antialiased}
a{color:inherit;text-underline-offset:3px}:focus-visible{outline:2px solid var(--acc);outline-offset:3px}main:focus{outline:0}
.skip{position:absolute;left:-9999px;top:8px;z-index:99;padding:8px 14px;background:var(--ink);color:var(--paper);font-weight:600}.skip:focus{left:8px}
.hd{border-bottom:1px solid var(--line)}
.top{display:flex;align-items:center;justify-content:space-between;gap:4px 20px;flex-wrap:wrap;min-height:64px;max-width:1280px;margin:0 auto;padding:0 var(--pad);font-size:14px}
.brand{padding:12px 0;font-size:17px;font-weight:600;letter-spacing:-.02em;text-decoration:none}.top nav{display:flex;gap:22px}.top nav a{padding:12px 0;text-decoration:none;white-space:nowrap}.top nav a:hover{box-shadow:inset 0 -2px 0 var(--acc)}
h1{margin:0 0 20px;font-size:clamp(34px,4.2vw,46px);line-height:1.05;font-weight:400;letter-spacing:-.045em;text-wrap:balance}
.px{display:block;font-family:Handjet,sans-serif;font-weight:520;font-size:1.13em;line-height:.9;letter-spacing:-.02em;color:var(--acc);font-variation-settings:"ELSH" 2,"ELGR" 1}
h2{margin:0 0 12px;font-size:22px;line-height:1.2;font-weight:500;letter-spacing:-.025em}h3{margin:0;font-size:18px;line-height:1.3;font-weight:500;letter-spacing:-.02em}
p{margin:0 0 16px}small,.dim{color:var(--dim)}small{font-size:14px}b{font-weight:600}
code{font-family:var(--mono);font-size:.875em;font-variant-ligatures:none;overflow-wrap:anywhere}
pre{margin:0 0 24px;padding:14px 16px;overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:11px;font:14px/1.6 var(--mono)}pre code{font-size:inherit;overflow-wrap:normal}
blockquote{margin:0 0 20px;padding:2px 0 2px 18px;border-left:4px solid var(--acc);color:var(--dim)}form{margin:0}form+*{margin-top:16px}label{display:inline-block}
button,.btn{display:inline-flex;align-items:center;min-height:44px;padding:8px 18px;border:1px solid var(--edge);border-radius:11px;background:var(--card);color:var(--ink);font:inherit;font-weight:500;text-decoration:none;cursor:pointer}
button:hover,.btn:hover{border-color:var(--ink)}.main{background:var(--ink);border-color:var(--ink);color:var(--paper)}
input:not([type=checkbox],[type=hidden]){width:100%;max-width:24rem;min-height:52px;padding:10px 16px;border:1px solid var(--edge);border-radius:11px;background:var(--card);color:var(--ink);font:inherit}select{min-height:44px;padding:8px 12px;border:1px solid var(--edge);border-radius:11px;background:var(--card);color:var(--ink);font:inherit}input[type=checkbox]{width:20px;height:20px;margin:0 6px 0 0;vertical-align:-4px;accent-color:var(--acc)}
summary{padding:6px 0;cursor:pointer;color:var(--dim);font-size:14px}
main{background:radial-gradient(circle,var(--dot) 1.05px,transparent 1.35px) 6px 6px/21.6px 21.6px}
.col{max-width:46rem;margin:0 auto;padding:48px 24px 72px;background:var(--paper);border-inline:1px solid var(--line);min-height:60vh}
.col h2{margin-top:36px}.col>ul:not([class]){margin:0 0 20px;padding:0;list-style:none;border-top:1px solid var(--line)}.col>ul:not([class])>li{padding:12px 0;border-bottom:1px solid var(--line)}.col li form{margin-top:10px}
.wrap{display:grid;gap:40px 56px;max-width:1232px;margin:0 auto;padding:48px calc(var(--pad) - 24px) 72px;border-inline:1px solid var(--line)}.wrap>*{min-width:0}
.plain{background:var(--paper);border-top:1px solid var(--line)}
.lede{margin:20px 0 24px;max-width:36ch;font-size:18px;color:var(--dim)}.big h1{margin:0;font-size:clamp(42px,4.2vw,52px);line-height:1;letter-spacing:-.05em}
.acts{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 20px}.acts .btn,.acts button{min-height:52px;padding:10px 22px}
.card{margin:0 0 20px;padding:22px 24px;background:var(--card);border:1px solid var(--line);border-radius:14px;box-shadow:0 18px 30px -26px #0009}.card>:last-child{margin-bottom:0}
.card ul{margin:0 0 16px;padding:0;list-style:none}.card>ul>li{padding:14px 0;border-top:1px solid var(--line)}.card li form{margin-top:10px}.card li li{padding:4px 0;font-size:14px;color:var(--dim)}.card li li button{min-height:36px;padding:4px 12px;margin-left:8px}
.card .rows>li{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 16px;min-height:60px;padding:8px 0}.card .rows form{margin:0}.card>form+ul{margin-top:20px}.acts>*{margin:0}
.card .sites{display:grid;grid-template-columns:repeat(auto-fill,minmax(9rem,1fr));column-gap:28px}.card .sites>li{padding:10px 0;font-size:14px;color:var(--dim)}.card .sites a{color:var(--ink);font-size:16px}
.who{display:flex;align-items:center;gap:14px;margin:0 0 20px}.who img,.face{width:56px;height:56px;flex:none;border-radius:50%;background:var(--line)}.who b{display:block;font-size:20px;line-height:1.3;letter-spacing:-.02em;overflow-wrap:anywhere}
.bar{display:block;height:12px;width:9rem;margin:6px 0;border-radius:6px;background:var(--line)}.bar+.bar{width:6rem}
.wait{display:block;margin:0 0 20px;padding:16px 24px;border:1px solid var(--warn);border-radius:14px;background:var(--card);color:var(--warn)}.said{margin:0 0 20px;padding:16px 24px;border:1px solid var(--line);border-left:4px solid var(--acc);border-radius:14px;background:var(--card)}
@media(min-width:900px){.wrap{grid-template-columns:minmax(0,21rem) minmax(0,1fr)}.plain .wrap{grid-template-columns:1fr 1fr}.stay{position:sticky;top:96px;align-self:start}}
@media(max-width:639px){.wrap,.col{border-inline:0;padding-inline:20px}.card{padding-inline:18px}.top nav{gap:18px}}`;

const ABOUT = 'Your Flisk Account: who you are on every Flisk site, in one place. Sign in with GitHub.';
const start = (title, about, main) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="${about}"><title>${title}</title><link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="theme-color" content="#fcfbf8" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#10110f" media="(prefers-color-scheme: dark)"><script src="https://flisk.si/assets/bar.js" defer></script><script src="https://flisk.si/assets/footer.js" defer></script><link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=1"><style>${CSS}</style></head><body><a class="skip" href="#main">Skip to content</a><div class="hd"><div class="top"><a class="brand" href="/">Flisk Account</a><nav aria-label="Flisk Account"><a href="/teams">Teams</a><a href="/your-data">Your data</a><a href="/docs">Docs</a><a href="https://github.com/flisk-sh/account">GitHub</a></nav></div></div><main id="main" tabindex="-1"${main}>`;

/** The start of a page with one column of text. `END` closes it. */
export const HEAD = (title, about = ABOUT) => start(title, about, ' class="col"');
/** The start of a page that lays out its own columns. */
export const WIDE = (title) => start(title, ABOUT, '');
export const END = '</main></body></html>';
