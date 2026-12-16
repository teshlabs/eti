// The v3 proposal's stylesheet. Colours come only from the v2 tokens (set as custom properties per theme).
export const css = (fontsDir) => `
${[400, 500, 600, 700, 800].map((w) => `@font-face{font-family:Inter;font-weight:${w};src:url("file://${fontsDir}/inter-latin-${w}-normal.woff2") format("woff2")}`).join("\n")}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:412px;height:915px;overflow:hidden;background:var(--base);color:var(--text);font-family:Inter,system-ui,sans-serif;font-size:16px;letter-spacing:-.01em;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
body{--line:color-mix(in srgb,var(--text) 14%,transparent);--surface:color-mix(in srgb,var(--text) 5%,var(--base));--surface2:color-mix(in srgb,var(--text) 9%,var(--base))}
.screen{position:relative;width:412px;height:915px;background:var(--base);overflow:hidden}
.screen.dim2{filter:none}
.status{height:32px}
.scroll{position:absolute;top:32px;left:0;right:0;bottom:0;overflow:hidden;padding-bottom:24px}
.scroll.withtabs{bottom:72px}
.scroll.withfoot{bottom:92px}
.bar{position:absolute;top:32px;left:0;right:0;height:48px;display:flex;align-items:center;justify-content:space-between;padding:0 8px 0 4px;z-index:3}
.bar.solid{background:var(--base);border-bottom:1px solid var(--line)}
.bar b{position:absolute;left:0;right:0;text-align:center;font-size:17px;font-weight:600;pointer-events:none}
.bk{display:flex;align-items:center;gap:0;font-size:17px;color:var(--text);min-height:44px;padding-right:8px}
.act{display:flex;min-width:44px;min-height:44px;align-items:center;justify-content:center;color:var(--text)}
header.bar + .scroll{top:80px}
.large{padding:20px 20px 12px}
header.bar + .scroll .large{padding-top:8px}
.large h1{font-size:34px;line-height:38px;font-weight:700;letter-spacing:-.035em}
.sub{margin-top:6px;font-size:15px;color:var(--dim);line-height:21px}
.pad{padding:12px 20px}
.hint{margin-top:12px;text-align:center;color:var(--dim);font-size:14px}
.grp{margin:12px 16px 20px}
.grp h2{font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);padding:0 4px 8px}
.list{background:var(--surface);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.row{display:flex;align-items:center;gap:12px;min-height:56px;padding:10px 16px;border-top:1px solid var(--line)}
.row:first-child{border-top:0}
.rt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.rt b{font-size:16px;font-weight:500}
.rt span{font-size:13px;color:var(--dim);line-height:18px}
.row em{font-style:normal;color:var(--dim);font-size:15px}
.ch{color:var(--faint);display:flex}
.note{font-size:13px;color:var(--dim);padding:8px 4px 0;line-height:18px}
.note2{font-size:12px;color:var(--dim)}
.flag{font-size:12px;font-weight:600;color:var(--accText);background:var(--acc);border-radius:999px;padding:4px 10px}
.tick{color:var(--acc);display:flex}
.swrow{position:relative;overflow:hidden}
.swrow .row{transform:translateX(-132px);background:var(--surface)}
.swipeact{position:absolute;right:0;top:0;bottom:0;width:132px;display:flex}
.swipeact span{flex:1;display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:600;background:var(--surface2);color:var(--text)}
.swipeact .del{background:var(--text);color:var(--base)}
.btn{min-height:52px;border-radius:14px;border:1px solid transparent;font:600 16px Inter,sans-serif;padding:0 20px;color:var(--text);background:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;letter-spacing:-.01em}
.btn.primary{background:var(--acc);color:var(--accText)}
.btn.big{width:100%;min-height:60px;font-size:18px;border-radius:16px}
.btn.ghost{border-color:var(--line);background:var(--surface2)}
.btn.danger{border-color:var(--line);color:var(--text);background:var(--surface);font-weight:500}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.two .btn{width:100%}
.foot{position:absolute;left:0;right:0;bottom:0;padding:12px 16px calc(16px);background:var(--base);border-top:1px solid var(--line)}
.tabs{position:absolute;left:0;right:0;bottom:0;height:72px;display:flex;background:var(--base);border-top:1px solid var(--line);padding-bottom:6px}
.tab{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:var(--dim);font-size:11px;font-weight:600;letter-spacing:.01em;position:relative}
.tab.on{color:var(--text)}
.tab.on::before{content:"";position:absolute;top:-1px;width:28px;height:3px;border-radius:0 0 3px 3px;background:var(--acc)}
.steps{display:flex;gap:6px;padding:0 20px 8px}
.steps i{flex:1;height:4px;border-radius:2px;background:var(--line)}
.steps i.on{background:var(--acc)}
.stepper{display:inline-flex;align-items:center;gap:0;border:1px solid var(--line);border-radius:999px;min-height:44px;overflow:hidden;background:var(--surface2)}
.stepper i{width:44px;text-align:center;font-style:normal;font-size:20px;color:var(--dim)}
.stepper em{min-width:20px;text-align:center;font-style:normal;font-weight:600}
.stepper.has em{color:var(--acc)}
.stepper.fixed{padding:0 16px;color:var(--dim)}
.sw{width:52px;height:32px;border-radius:999px;background:var(--line);position:relative;flex:none}
.sw i{position:absolute;top:3px;left:3px;width:26px;height:26px;border-radius:50%;background:var(--text);opacity:.75}
.sw.on{background:var(--acc)}
.sw.on i{left:23px;background:var(--accText);opacity:1}
.seg{display:flex;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.swatch{width:44px;height:44px;border-radius:12px;border:2px solid;display:flex;align-items:flex-end;justify-content:flex-end;padding:6px;flex:none}
.swatch u{width:14px;height:14px;border-radius:50%}
.bignum{text-align:center;padding:12px 0 4px}
.bignum b{display:block;font-size:64px;line-height:64px;font-weight:700;letter-spacing:-.05em}
.bignum small{font-size:28px;font-weight:600}
.bignum span{display:block;margin-top:8px;color:var(--dim);font-size:14px}
.cen{text-align:center;font-size:20px;font-weight:600;margin-top:16px;letter-spacing:-.025em}
.orbwrap{display:flex;justify-content:center;padding:24px 0 4px}
.orb{width:132px;height:132px;border-radius:50%;border:2px solid var(--acc);position:relative;display:flex;align-items:center;justify-content:center;box-shadow:0 0 40px var(--glow)}
.orb i{position:absolute;inset:-18px;border-radius:50%;border:1px solid var(--accSoft)}
.orb i+i{inset:-38px;opacity:.5}
.clip{display:flex;align-items:center;gap:12px;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px 16px;min-height:64px}
.clip i{flex:1;height:4px;border-radius:2px;background:var(--line);overflow:hidden;display:block}
.clip u{display:block;height:100%;background:var(--acc)}
.clip em{font-style:normal;color:var(--dim);font-size:13px}
.rta{margin:4px 16px;color:var(--acc);background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:12px 12px 6px}
.rta svg{width:100%;height:96px;display:block}
.rta.short svg{height:56px}
.axis{display:flex;justify-content:space-between;color:var(--dim);font-size:11px;padding-top:4px}
.article h1{font-size:30px;line-height:34px;font-weight:700;letter-spacing:-.035em;margin:6px 0 12px}
.article p{color:var(--dim);font-size:16px;line-height:24px;margin-bottom:20px}
.article ol{padding-left:22px;line-height:28px;font-size:16px;margin-top:6px}
.cap{font-size:12px;font-weight:600;letter-spacing:.08em;color:var(--dim);text-transform:uppercase}
.skel{border-radius:14px;background:linear-gradient(90deg,var(--surface),var(--surface2),var(--surface));margin-bottom:10px;border:1px solid var(--line)}
.empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:64px 32px;gap:10px}
.empty b{font-size:20px;font-weight:600;letter-spacing:-.025em}
.empty p{color:var(--dim);font-size:15px;line-height:22px;margin-bottom:10px}
.eico{width:64px;height:64px;border-radius:50%;background:var(--surface2);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;color:var(--dim)}
.empty.err .eico{color:var(--text);border-color:var(--zone)}
.scrim{position:absolute;inset:0;background:rgba(0,0,0,.5)}
.sheet{position:absolute;left:0;right:0;bottom:0;background:var(--surface2);border-top:1px solid var(--line);border-radius:24px 24px 0 0;padding:0 0 20px;color:var(--text)}
.sheet h3{font-size:20px;font-weight:600;padding:4px 20px 8px;letter-spacing:-.025em}
.sheet .list{background:var(--surface)}
.grab{display:block;width:36px;height:4px;border-radius:2px;background:var(--text);opacity:.3;margin:10px auto 6px}
.sheetacts{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:4px 16px 0}
.sheetacts .btn{min-height:48px}
.livetop{position:absolute;top:32px;left:0;right:0;height:56px;display:flex;align-items:center;gap:10px;padding:0 20px;border-bottom:1px solid var(--line);background:var(--base);z-index:3}
.livetop .who{font-weight:600;font-size:16px;flex:1}
.livetop .mom{font-size:13px;font-weight:600;border:1px solid var(--line);border-radius:999px;padding:6px 12px;color:var(--dim);background:var(--surface)}
.dotlive{width:10px;height:10px;border-radius:50%;background:var(--faint)}
.dotlive.good{background:var(--acc);box-shadow:0 0 0 4px var(--accSoft)}
.dotlive.fix{background:var(--acc);box-shadow:0 0 0 4px var(--accSoft)}
.dotlive.feedback{background:var(--hot);box-shadow:0 0 0 5px var(--glow)}
.live{top:88px}
.verdict{margin:12px 16px 12px;border-radius:22px;padding:22px 20px 22px;background:var(--surface);border:1px solid var(--line);position:relative}
.verdict small{font-size:12px;font-weight:700;letter-spacing:.1em;color:var(--dim)}
.verdict h1{font-size:40px;line-height:42px;font-weight:700;letter-spacing:-.04em;margin:10px 0 10px}
.verdict p{color:var(--dim);font-size:16px;line-height:23px}
.verdict.good{border-color:var(--zone);box-shadow:0 0 60px var(--glow) inset}
.verdict.good small{color:var(--acc)}
.verdict.fix{border-color:var(--acc)}
.verdict.fix small{color:var(--acc)}
.verdict.fix h1{font-size:36px;line-height:38px}
.verdict.feedback{border:2px solid var(--hot);box-shadow:0 0 70px var(--glow)}
.verdict.feedback small{color:var(--hot)}
.verdict.feedback h1{font-weight:800}
.verdict.off small{color:var(--text)}
.verdict.compact{padding:16px 20px}
.verdict.compact h1{font-size:30px;margin:6px 0 0}
.lvl{display:flex;align-items:center;gap:10px;margin-top:18px;font-size:13px;color:var(--dim)}
.lvl span:first-child{color:var(--text);font-weight:600;font-size:15px}
.lvl i{flex:1;height:6px;border-radius:3px;background:var(--line);display:block;overflow:hidden}
.lvl u{display:block;height:100%;background:var(--acc)}
.where{display:flex;gap:14px;align-items:center;margin-top:18px;padding:14px;border-radius:14px;background:var(--base);border:1px solid var(--line)}
.where span{display:block;font-size:13px;color:var(--dim)}
.where b{display:block;font-size:17px;font-weight:600;margin:2px 0}
.fader{width:36px;height:76px;border-radius:18px;background:var(--surface2);border:1px solid var(--line);position:relative;flex:none}
.fader i{position:absolute;left:4px;right:4px;top:18px;height:16px;border-radius:8px;background:var(--acc)}
.strip{display:grid;grid-template-columns:104px 1fr;grid-template-rows:auto auto;column-gap:12px;align-items:center;padding:12px 16px;border-top:1px solid var(--line);min-height:56px}
.strip:first-child{border-top:0}
.strip .lab{color:var(--dim);font-size:13px;grid-row:1}
.strip b{font-size:16px;font-weight:600;grid-column:2;grid-row:1}
.strip b.flag{background:none;color:var(--text);padding:0}
.strip b.flag::after{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--acc);margin-left:8px;vertical-align:middle}
.meter{grid-column:1 / 3;grid-row:2;height:6px;border-radius:3px;background:var(--line);position:relative;margin-top:8px}
.meter .zone{position:absolute;left:34%;width:32%;top:0;bottom:0;background:var(--zone);border-radius:3px}
.meter .dot{position:absolute;top:-4px;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:var(--text)}
.meter .dot.flag{background:var(--acc);box-shadow:0 0 0 3px var(--accSoft)}
`;
