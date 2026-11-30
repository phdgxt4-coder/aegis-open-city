import { campaignChapters, campaignCities, campaignMissions, campaignTitans, sideMissions } from './campaign-data.js';

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};

export function createCampaignUI(host, options = {}) {
  const { onNewGame = () => {}, onContinue = () => {}, onOpen = () => {}, onClose = () => {}, onSettings = () => {}, getProgress = () => ({}) } = options;
  const style = el('style');
  style.textContent = `
    .aegis-menu[hidden]{display:none!important}
    .aegis-menu{position:absolute;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:env(safe-area-inset-top,12px) env(safe-area-inset-right,12px) env(safe-area-inset-bottom,12px) env(safe-area-inset-left,12px);box-sizing:border-box;background:radial-gradient(ellipse at 50% 25%,rgba(25,48,68,.78),rgba(3,7,13,.94) 68%);color:#eaf2ff;font-family:system-ui,'Segoe UI',Tahoma,sans-serif;direction:rtl}
    .aegis-panel{width:min(940px,100%);height:min(680px,100%);max-height:100%;display:flex;flex-direction:column;border:1px solid rgba(114,190,220,.35);border-radius:18px;background:linear-gradient(145deg,rgba(10,20,31,.97),rgba(5,9,15,.97));box-shadow:0 20px 80px #000b,0 0 38px #38b8df14;overflow:hidden}
    .aegis-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid #7093a533;background:linear-gradient(90deg,#1a352f55,#111b2955)}
    .aegis-brand{font-size:22px;letter-spacing:.15em;font-weight:900;color:#e7f6ff}.aegis-brand small{display:block;font-size:10px;letter-spacing:.22em;color:#8ea9bd;font-weight:500;margin-top:2px}
    .aegis-body{padding:18px;overflow:auto;overscroll-behavior:contain}.aegis-kicker{font-size:11px;letter-spacing:.22em;color:#56d2c1;font-weight:700}.aegis-title{font-size:clamp(26px,5vw,46px);line-height:1.1;margin:8px 0;color:#f4f8ff}.aegis-sub{color:#a8bac9;line-height:1.7;max-width:680px}
    .aegis-actions{display:flex;flex-wrap:wrap;gap:9px;margin-top:20px}.aegis-btn{font:inherit;font-size:14px;font-weight:750;color:#eaf4ff;background:#172c3c;border:1px solid #47869d88;border-radius:10px;padding:10px 15px;min-height:44px;cursor:pointer}.aegis-btn.primary{background:linear-gradient(120deg,#0c736d,#14516b);border-color:#54d5c4aa}.aegis-btn.quiet{background:#111923;border-color:#56687866}.aegis-btn:disabled{opacity:.42;cursor:not-allowed}.aegis-btn:focus-visible,.aegis-link:focus-visible,input:focus-visible{outline:2px solid #ffcf60;outline-offset:2px}
    .aegis-note{padding:10px 12px;border-right:3px solid #ffbe4f;background:#ffbe4f12;color:#d8c8a8;border-radius:6px;line-height:1.7;margin-top:14px;font-size:13px}.aegis-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}.aegis-tab.active{border-color:#55d3c4;color:#6be2d1;background:#0e3334}.aegis-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:10px}.aegis-card{border:1px solid #46617366;background:#101923;border-radius:12px;padding:12px}.aegis-card h3{font-size:15px;margin:0 0 6px;color:#f2f6fb}.aegis-card p{font-size:13px;color:#aebdca;line-height:1.6;margin:5px 0;white-space:pre-wrap;overflow-wrap:anywhere}.aegis-card .meta{font-size:11px;color:#59cabb;font-weight:700;margin-bottom:5px}.aegis-card .status{display:inline-block;font-size:11px;color:#ffcc73;margin-top:5px}.aegis-scroll{display:grid;gap:9px}.aegis-row{display:flex;gap:12px;align-items:flex-start}.aegis-row label{flex:1;font-size:13px;color:#dce6ed;line-height:1.6}.aegis-row input[type=range]{width:min(240px,42vw);accent-color:#50d0c1}.aegis-row input[type=checkbox]{width:20px;height:20px;accent-color:#50d0c1}.aegis-value{min-width:38px;color:#9fe4dd;text-align:left;font-variant-numeric:tabular-nums}.aegis-back{margin-bottom:12px}.aegis-footer{display:flex;justify-content:space-between;align-items:center;gap:12px;border-top:1px solid #7093a522;padding:10px 16px;color:#7f97a9;font-size:11px}.aegis-dossier{white-space:pre-wrap;font-size:12px;line-height:1.7;color:#b8c6d1;font-family:system-ui,'Segoe UI',Tahoma,sans-serif}
    .aegis-card details{margin-top:8px;color:#94c9d0;font-size:12px}.aegis-card summary{cursor:pointer;padding:5px 0}.aegis-card details p{margin-top:6px}
    @media(max-width:560px){.aegis-panel{border-radius:12px}.aegis-head{padding:11px 13px}.aegis-body{padding:13px}.aegis-brand{font-size:18px}.aegis-footer{padding:8px 12px}.aegis-row{flex-wrap:wrap}.aegis-row input[type=range]{width:100%}}
  `;
  host.appendChild(style);
  const overlay = el('div', 'aegis-menu');
  overlay.hidden = true;
  const panel = el('section', 'aegis-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', 'قائمة AEGIS');
  overlay.appendChild(panel);
  host.appendChild(overlay);

  let page = 'home';
  let bookTab = 'campaign';
  let selectedChapter = null;
  let settings = {};
  let canContinue = false;
  let isVisible = false;

  const hide = () => {
    if (!isVisible) return;
    isVisible = false;
    overlay.hidden = true;
    onClose();
  };
  const show = (next = 'home') => {
    const wasHidden = !isVisible;
    isVisible = true;
    page = next;
    overlay.hidden = false;
    if (wasHidden) onOpen();
    render();
  };
  const button = (label, action, cls = '') => {
    const b = el('button', `aegis-btn ${cls}`, label);
    b.type = 'button'; b.addEventListener('click', action); return b;
  };
  const head = (title = 'AEGIS') => {
    const h = el('header', 'aegis-head');
    const brand = el('div', 'aegis-brand', title);
    const small = el('small', '', 'FALLEN CITY · 2098'); brand.appendChild(small);
    h.appendChild(brand);
    h.appendChild(button('إغلاق', hide, 'quiet'));
    return h;
  };
  const footer = () => {
    const f = el('footer', 'aegis-footer');
    const left = el('span', '', 'مرجع القصة: حزمة AEGIS المعتمدة');
    const right = el('span', '', 'واجهة عربية · حفظ محلي على هذا الجهاز');
    f.append(left, right); return f;
  };
  const rebuild = (title) => {
    panel.replaceChildren(head(title), el('main', 'aegis-body'), footer());
    return panel.querySelector('.aegis-body');
  };
  const makeBack = (body, target = 'home') => body.appendChild(button('رجوع', () => show(target), 'quiet aegis-back'));
  const renderHome = () => {
    const body = rebuild();
    body.append(el('div', 'aegis-kicker', 'SIMULATION · NOVA CITY'), el('h1', 'aegis-title', 'البشرية مش رقم في نظام.'), el('p', 'aegis-sub', '2098. إيثان ڤيل يحاول حماية نورا، وفصل الجوقة عن شبكة الأرض من غير ما يمحو الآلات أو يترك المدنيين خلفه.'));
    const actions = el('div', 'aegis-actions');
    if (!canContinue) actions.appendChild(button('ابدأ لعبة جديدة', startNewGame, 'primary'));
    else {
      actions.append(button('كمّل', () => { hide(); onContinue(); }, 'primary'));
      actions.appendChild(button('ابدأ لعبة جديدة', () => { if (confirm('سيبدأ ملف لعب جديد، مع حفظ نسخة من التقدم الحالي في أرشيف محلي قبل المتابعة. هل تريد المتابعة؟')) startNewGame(); }, 'quiet'));
    }
    actions.append(button('اختيار فصل', () => { page = 'book'; bookTab = 'campaign'; selectedChapter = null; render(); }, ''));
    actions.append(button('دفتر القصة', () => { page = 'book'; bookTab = 'campaign'; selectedChapter = null; render(); }, ''));
    actions.append(button('الإعدادات', () => { page = 'settings'; render(); }, ''));
    actions.append(button('اعتمادات وتراخيص', () => { page = 'credits'; render(); }, 'quiet'));
    body.appendChild(actions);
    const note = el('div', 'aegis-note', 'حالة البناء: M01–M03 منفذة جزئيًا وانتقالاتها مختبرة آليًا؛ M04–M06 منفذة جزئيًا مع أهداف وحفظ ومسح/قتال واختبارات حالة آلية؛ M07–M09 موصولة جزئيًا مع لغز البرج وموجتين من الأعداء وسجل البنك. حوار C01 وC02 وانتقال البنك مبسط، واللعب اليدوي والهاتف الحقيقي لم يُختبرا. M10–M72 وبقية المدن موثقة فقط.');
    body.appendChild(note);
  };
  const startNewGame = () => { if (onNewGame() === false) { alert('تعذّر حفظ النسخة الاحتياطية؛ لم يبدأ ملف جديد.'); return; } hide(); };
  const renderBook = () => {
    const body = rebuild('دفتر القصة'); makeBack(body);
    const tabs = el('div', 'aegis-tabs');
    for (const [id, label] of [['campaign','الحملة'],['side','المهام الجانبية'],['state','حالة النهاية']]) {
      const b = button(label, () => { bookTab = id; selectedChapter = null; render(); }, `aegis-tab ${bookTab===id?'active':''}`); tabs.appendChild(b);
    }
    body.appendChild(tabs);
    if (bookTab === 'campaign') {
      if (selectedChapter == null) {
        body.appendChild(el('p','aegis-sub',`الحملة الرئيسية: ${campaignMissions.length} مهمة في ${campaignChapters.length} فصلًا. تُعرض المواصفات كما وردت في المرجع؛ لا يمكن تشغيل المهمات غير المنفذة من هذا الدفتر.`));
        const grid = el('div','aegis-grid');
        for (const ch of campaignChapters) {
          const items = campaignMissions.filter(m => m.chapterId === ch.id);
          const card = el('article','aegis-card');
          card.append(el('div','meta',`الفصل ${ch.id} · ${items.length} مهام`),el('h3','',ch.title),el('p','',items.slice(0,3).map(m=>`${m.id} — ${m.title}`).join('\n')));
          card.appendChild(button('عرض الفصل',()=>{selectedChapter=ch.id;render();},'quiet'));
          grid.appendChild(card);
        }
        body.appendChild(grid);
      } else {
        const ch = campaignChapters.find(x=>x.id===selectedChapter);
        body.appendChild(button('كل الفصول',()=>{selectedChapter=null;render();},'quiet aegis-back'));
        body.append(el('div','aegis-kicker',`الفصل ${selectedChapter}`),el('h2','aegis-title',ch?.title||''));
        const list=el('div','aegis-scroll');
        for (const m of campaignMissions.filter(x=>x.chapterId===selectedChapter)) {
          const card=el('article','aegis-card');
          card.append(el('div','meta',`${m.id} · ${m.place||'المكان حسب المستند'}`),el('h3','',m.title));
          if(m.goal) card.append(el('p','',m.goal));
          if(m.gameplay) card.append(el('p','',m.gameplay));
          if(m.dialogue) card.append(el('p','',m.dialogue));
          if(m.success) card.append(el('p','',`النجاح: ${m.success}`));
          if(m.failure) card.append(el('p','',`الفشل: ${m.failure}`));
          if(m.spec){const details=el('details');details.append(el('summary','', 'النص الكامل من المرجع'));details.append(el('p','',m.spec));card.appendChild(details)}
          const missionNo = Number(m.id.slice(1));
          const activeNo = Number((getProgress() || {}).activeMission || 1);
          const live = missionNo >= 1 && missionNo <= 9;
          const status = missionNo >= 1 && missionNo <= 3
            ? `${missionNo === activeNo ? 'المهمة الحالية' : missionNo < activeNo ? 'ضمن التقدم الحالي' : 'ضمن الافتتاحية المتاحة'} — منفذة جزئيًا؛ انتقالات الحالة مختبرة آليًا واللعب اليدوي مطلوب`
            : missionNo <= 6
              ? `${missionNo === activeNo ? 'المهمة الحالية' : missionNo < activeNo ? 'ضمن التقدم الحالي' : 'ضمن الدفعة المتاحة'} — منفذة جزئيًا؛ أهداف التقدم والحفظ ومسارات المسح/القتال مختبرة آليًا، واللعب اليدوي مطلوب`
              : live
                ? `${missionNo === activeNo ? 'المهمة الحالية' : missionNo < activeNo ? 'ضمن التقدم الحالي' : 'ضمن الدفعة المتاحة'} — أهداف M07–M09 وحفظها مختبرة آليًا؛ المشاهد مبسطة واللعب اليدوي مطلوب`
              : 'مواصفة مرجعية — غير منفذة بعد';
          card.append(el('span','status',status));
          list.appendChild(card);
        }
        body.appendChild(list);
      }
    } else if (bookTab === 'side') {
      body.appendChild(el('p','aegis-sub','هذه الأنشطة الاثنا عشر محفوظة من المرجع؛ محتواها للقراءة الآن، ولم تُربط بعد بأهداف قابلة للعب.'));
      const list=el('div','aegis-grid');
      for(const s of sideMissions){
        const card=el('article','aegis-card');
        card.append(el('div','meta',s.id),el('h3','',s.title));
        if(s.start)card.append(el('p','',`البداية: ${s.start}`));
        if(s.goal)card.append(el('p','',s.goal));
        if(s.gameplay)card.append(el('p','',s.gameplay));
        if(s.reward)card.append(el('p','',`المكافأة: ${s.reward}`));
        if(s.spec){const details=el('details');details.append(el('summary','', 'النص الكامل من المرجع'));details.append(el('p','',s.spec));card.appendChild(details)}
        card.append(el('span','status','مواصفة مرجعية — غير منفذة بعد'));
        list.appendChild(card);
      }
      body.appendChild(list);
    } else {
      const state=getProgress()||{};
      body.append(el('p','aegis-sub','تحدد القصة نهاية واحدة؛ المتغيرات التالية تغيّر تفاصيل الخاتمة فقط. الواجهة لا تمنح إنقاذًا أو تحرير Titan تلقائيًا.'));
      const cards=el('div','aegis-grid');
      const values=[['CIVILIANS_RESCUED',state.CIVILIANS_RESCUED??'غير مطبق'],['TITANS_FREED',state.TITANS_FREED??'غير مطبق'],['042_MEMORY',state['042_MEMORY']??'غير مطبق'],['VOSS_EVIDENCE',state.VOSS_EVIDENCE??'غير مطبق']];
      for(const [key,value] of values){const c=el('article','aegis-card');c.append(el('div','meta','متغير نهاية'),el('h3','',key),el('p','',String(value)));cards.appendChild(c)}
      body.appendChild(cards);
      body.append(el('h3','',`المدن السبع (موثقة فقط): ${campaignCities.join(' · ')}`),el('p','aegis-sub',`Titans (غير منفذة في نسخة المدينة المفتوحة): ${campaignTitans.join(' · ')}`));
    }
  };
  const rangeSetting = (label,key,min,max,step,format) => {
    const row=el('div','aegis-row');const l=el('label','',label);const input=el('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=settings[key]??min;const val=el('span','aegis-value',format(Number(input.value)));input.addEventListener('input',()=>{settings[key]=Number(input.value);val.textContent=format(settings[key]);onSettings(settings)});row.append(l,input,val);return row;
  };
  const toggleSetting = (label,key) => {
    const row=el('div','aegis-row');const l=el('label','',label);const input=el('input');input.type='checkbox';input.checked=!!settings[key];input.addEventListener('change',()=>{settings[key]=input.checked;onSettings(settings)});row.append(l,input);return row;
  };
  const renderSettings=()=>{
    const body=rebuild('الإعدادات');makeBack(body);
    body.append(el('p','aegis-sub','تُحفظ الخيارات على هذا الجهاز. الصوت والحساسية والصعوبة والمساعدة والجودة ومعدل الإطارات مرتبطة بإعدادات اللعبة الحالية.'));
    const list=el('div','aegis-scroll');
    list.append(rangeSetting('الصوت العام','master',0,1,.05,v=>`${Math.round(v*100)}%`),rangeSetting('الموسيقى','music',0,1,.05,v=>`${Math.round(v*100)}%`),rangeSetting('المؤثرات','sfx',0,1,.05,v=>`${Math.round(v*100)}%`),rangeSetting('الأجواء','ambient',0,1,.05,v=>`${Math.round(v*100)}%`),rangeSetting('حساسية الكاميرا','sensitivity',.5,2,.1,v=>`${v.toFixed(1)}×`),rangeSetting('الصعوبة','difficulty',0,2,1,v=>['سهل','عادي','صعب'][v]),rangeSetting('الجودة','quality',0,3,1,v=>['تلقائية','عالية','متوسطة','منخفضة'][v]));
    list.append(toggleSetting('حدّ أقصى 30 إطارًا/ثانية','fps30'),toggleSetting('مساعدة التعافي','assist'));
    body.appendChild(list);
    body.appendChild(button('تطبيق وحفظ الإعدادات',hide,'primary'));
  };
  const renderCredits=()=>{
    const body=rebuild('اعتمادات وتراخيص');makeBack(body);
    body.append(el('h2','aegis-title','الأصول قبل إعادة التوزيع'),el('p','aegis-sub','اقرأ جدول التراخيص الموجود في ASSETS_LICENSES.md. ما زالت مصادر وتراخيص بعض ملفات الشخصيات والأصوات والمجسمات غير مكتملة في README؛ لذلك لا تضف أصولًا جديدة أو تنسب ترخيصًا غير متحقق منه.'));
    const a=el('a','aegis-btn aegis-link','فتح جدول تراخيص الأصول');a.href='./ASSETS_LICENSES.md';a.target='_blank';a.rel='noopener';body.appendChild(a);
    body.append(el('div','aegis-note','هذه نسخة ويب ثابتة؛ لا تُرسل بيانات اللعب إلى خادم. الحفظ والإعدادات محليان في المتصفح.'));
  };
  const render=()=>{
    if(!isVisible)return;
    if(page==='home')renderHome();else if(page==='book')renderBook();else if(page==='settings')renderSettings();else renderCredits();
  };
  return {
    show,
    hide,
    isOpen:()=>isVisible,
    refresh:({hasSave,initialSettings}={})=>{if(hasSave!=null)canContinue=!!hasSave;if(initialSettings)settings={...initialSettings};render()},
    setSettings:value=>{settings={...settings,...value};render()},
    openBook:()=>{page='book';bookTab='campaign';selectedChapter=null;show('book')},
    openSettings:()=>show('settings'),
    openHome:()=>show('home'),
    dispose:()=>{overlay.remove();style.remove();},
  };
}
