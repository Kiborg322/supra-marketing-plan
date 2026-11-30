import {readFile, writeFile, rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const planPath=fileURLToPath(new URL('../plan.json',import.meta.url));
const input=process.argv[2];
if(!input)throw Error('Pass a successful GET range result as JSON (not credentials).');
let raw=JSON.parse(await readFile(input,'utf8'));
const rows=raw.values, old=JSON.parse(await readFile(planPath,'utf8'));
const text=v=>String(v??'').replace(/\s+/g,' ').trim(), key=v=>text(v).toLocaleLowerCase('ru');
const names=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const date=(v,i)=>{
 const val=text(v);if(!val)return '';
 const m=/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(val);
 if(!m)throw Error('Неверный формат даты в строке '+i);
 const y=m[3].length===2?'20'+m[3]:m[3], iso=[y,m[2].padStart(2,'0'),m[1].padStart(2,'0')].join('-');
 if(new Date(iso).toISOString().slice(0,10)!==iso)throw Error('Несуществующая дата в строке '+i);
 return iso;
};
const header={1:'Месяц',4:'Название',5:'Описание (механика для гостя)',8:'Спрос периода',9:'Опорная квартала',11:'Дата запуска',12:'Дата окончания',13:'Центр',14:'Меоре',15:'Диди',16:'Романи',17:'Доставка',20:'Статус',22:'Маркетинг менеджер ввода',42:'KPI (план)'};
if(!Array.isArray(rows)||Object.entries(header).some(([i,h])=>text(rows[0]?.[i])!==h))
 throw Error('Источник пуст или структура колонок изменилась; календарь не изменён.');
const kpi=v=>{
 let s=text(v).replace(/Продажи СП \(шт, ₽\); порог: ≥ \+500 тыс ₽ и ≥ \+200 гостей в канале/gi,'Продажи СП; прирост выше порога сети по выручке и гостям')
 .replace(/Заказы и выручка доставки \(по «Категории заказа»\); порог: ≥ \+500 тыс ₽ и ≥ \+200 заказов/gi,'Рост заказов и выручки доставки выше порога сети')
 .replace(/\(шт\s*,\s*₽\)/gi,'(шт.)')
 .replace(/[+≥≤>≈~−-]*\s*\d[\d\s.,]*(?:тыс\.?|млн\.?)?\s*(?:₽|руб(?:лей|\.)?)/giu,'порог сети')
 .replaceAll('₽','').trim();
 return s||'—';
};
const next=[],months={},changes=[],pending=[];
let block=null,hasStart=false;
for(let i=1;i<rows.length;i++){
 const row=rows[i],name=text(row[4]);if(!name)continue;
 const explicit=names.find(a=>key(a)===key(row[1]));
 const head=/^([А-ЯЁ]+)\s+(20\d\d)$/u.exec(name);
 if(head&&explicit&&key(head[1])===key(explicit)){
  block={name:explicit, mi:names.indexOf(explicit)+1,y:Number(head[2])};
  if(block.y*12+block.mi<2026*12+10)continue;
  hasStart ||= block.y===2026&&block.mi===10;
  months[explicit]={demand:text(row[8]),text:text(row[5])};
  continue;
 }
 if(!block||block.y*12+block.mi<2026*12+10)continue;
 const start=date(row[11],i+1);if(!start)continue;
 if(!explicit&&(Number(start.slice(0,4))!==block.y||Number(start.slice(5,7))!==block.mi))continue;
 const end=date(row[12],i+1)||start;
 if(end<start)throw Error('Дата окончания раньше начала, строка '+(i+1));
 const rp=['Ц','М','Д','Р','Дост'].filter((_,j)=>!!text(row[13+j])&&!/^(0|false|нет)$/iu.test(text(row[13+j])));
 pending.push({n:name,m:text(row[5]),s:start,e:end,r:rp,core:/^(true|1|да)$/iu.test(text(row[9])),ss:text(row[20])||'Не начато',o:text(row[22])||'—',k0:row[42]});
}
if(!hasStart||!months['Ноябрь']||!months['Декабрь']||pending.length<10)
 throw Error('Не найдены основные месяцы или слишком мало строк. Данные сохранены без изменений.');
const used=new Set(),matches=new Map();
const dateMs=x=>new Date(x).getTime(), candidates=[];
for(let i=0;i<pending.length;i++)for(let j=0;j<old.activities.length;j++){
 const a=pending[i], b=old.activities[j];
 if(key(a.n)===key(b.n))candidates.push({i,j,d:Math.abs(dateMs(a.s)-dateMs(b.s))});
}
for(const {i,j} of candidates.sort((a,b)=>a.d-b.d||a.i-b.i||a.j-b.j))
 if(!used.has(j)&&!matches.has(i)){used.add(j);matches.set(i,old.activities[j]);}
const showDate=d=>new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',day:'numeric',month:'long'}).format(new Date(d+'T00:00:00Z'));
const span=(s,e)=>s===e?showDate(s):showDate(s)+' – '+showDate(e);
for(let i=0;i<pending.length;i++){
 const {core,k0,...a}=pending[i], b=matches.get(i);
 if(b?.n&&key(b.n)===key(a.n)&&a.n===a.n.toLocaleLowerCase('ru')&&b.n!==b.n.toLocaleLowerCase('ru'))a.n=b.n;
 const st=a.ss==='Отмена'?'cut':core?'core':b?.st&&b.st!=='cut'&&b.st!=='core'?b.st:b?'sup':/тест/iu.test(a.n)?'test':'sup';
 next.push({...a,st,k:b?.k??kpi(k0),...(b?.why!=null?{why:b.why}:{})});
 if(!b){changes.push('Добавлено: '+a.n);continue}
 if(a.ss==='Отмена'&&b.ss!=='Отмена')changes.push('Отменено: '+a.n);
 if(a.s!==b.s||a.e!==b.e)changes.push(a.n+': даты '+span(b.s,b.e)+' → '+span(a.s,a.e));
 if(a.o!==b.o)changes.push(a.n+': ответственный '+b.o+' → '+a.o);
 if(a.ss!==b.ss&&a.ss!=='Отмена')changes.push(a.n+': статус '+b.ss+' → '+a.ss);
 if(a.m!==text(b.m)||JSON.stringify(a.r)!==JSON.stringify(b.r)||a.n!==b.n||st!==b.st)
  changes.push(a.n+': уточнены параметры активности');
}
let removed=0;
old.activities.forEach((a,i)=>{if(used.has(i))return;if(a.ss==='Предложение'){next.push(a);return;}removed++;changes.push('Убрано: '+a.n);});
if(removed>Math.max(10,old.activities.length*.25))throw Error('Слишком много удалений: '+removed+'. Требуется проверить диапазон.');
for(const [month,v] of Object.entries(months))if(v.demand!==text(old.months?.[month]?.demand)||v.text!==text(old.months?.[month]?.text))
 changes.push('Обновлено описание: '+month);
const out={activities:next,months,syncedAt:new Date().toISOString(),changes:[...new Set(changes)].slice(0,15)};
await writeFile(planPath+'.tmp',JSON.stringify(out,null,2)+'\n','utf8');
await rename(planPath+'.tmp',planPath);
console.log(JSON.stringify({activities:next.length,removed,changed:changes.length,months:Object.keys(months),syncedAt:out.syncedAt}));
