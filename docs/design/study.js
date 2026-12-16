const defaults={count:5,base:300,extra:100,limit:2,access:'unlisted'}
const format=n=>n.toLocaleString('en-US')
function restoreStudy(key,fallback){
 try{let d=JSON.parse(localStorage.getItem('ft4-'+key));if(d&&['public','unlisted'].includes(d.access)&&['count','base','extra','limit'].every(k=>Number.isSafeInteger(d[k])&&d[k]>=0&&d[k]<=999999))return d}catch{}
 return {...fallback}
}
const remember=(k,d)=>{try{localStorage.setItem('ft4-'+k,JSON.stringify(d))}catch{}}
let draft=restoreStudy('draft',defaults),published=restoreStudy('published',{...defaults,access:'public'}),submitted=false
const num=(k,t,unit,min=1)=>'<label class="nlabel">'+t+'<span class="field num"><input data-n="'+k+'" type="number" min="'+min+'" max="999999" step="1" required inputmode="numeric" value="'+draft[k]+'"><small>'+unit+'</small></span></label>'
const choiceAccess=(k,l,d)=>'<label class="access"><input type="radio" name="access" value="'+k+'" '+(draft.access===k?'checked':'')+'><span><b>'+l+'</b><small>'+d+'</small></span></label>'
const budgetBox='<aside class="card pad stack budget" aria-live="polite"></aside>'
views.audience=()=>author(2,'<fieldset class="accessGroup"><legend>Who can join?</legend>'+choiceAccess('public','Public','Listed in Explore tests.')+choiceAccess('unlisted','Unlisted','Only people with the link can find it. Anyone can forward the link.')+'</fieldset>'+pair(num('count','Participants','people'),field('Device','Desktop '+icon('monitor')))+field('Experience','New to CKB Keyway · Familiar with CKB')+field('Estimated time','5 minutes')+pair(num('base','Per attempt','CKB'),num('extra','Per follow-up','CKB'))+num('limit','Follow-up limit','per study',0)+'<small>Set the limit to 0 to skip follow-ups. Completed and stopped attempts pay equally.</small>',budgetBox)
views.publish=()=>author(3,studyTile+'<p class="sub">'+task+'</p>'+row('Participants',format(draft.count)+' new to CKB Keyway')+row('Device','Desktop')+row('Time','5 minutes')+row('Access',draft.access==='public'?'Public · Explore tests':'Unlisted · Link only')+a('Edit participants and budget','audience','link')+a('Edit brief','brief','link')+box('<b>Each payout needs your approval.</b><p>Publishing doesn’t lock funds or send a payment.</p>','tight'),budgetBox)
function syncBudget(){
 const el=page.querySelector('.budget');if(!el)return
 const {count,base,extra,limit}=draft,first=count*base,second=limit*extra,total=first+second+1
 const valid=!page.querySelector('[data-n]:invalid')&&count>0&&base>0&&extra>0
 const issue=!valid?'Enter whole numbers. Only the follow-up limit can be zero.':limit>count?'Allow at most one follow-up per participant.':total>2003?'Short by '+format(total-2003)+' CKB':''
 el.innerHTML='<h3>Study budget</h3>'+(valid?row(format(count)+' × '+format(base)+' CKB per attempt',format(first)+' CKB')+row(format(limit)+' × '+format(extra)+' CKB per follow-up',format(second)+' CKB')+row('Routing fee cap','1 CKB')+line+row('Maximum spend',format(total)+' CKB')+row('Available before launch','2,003 CKB'):'')+(issue?'<b class="problemText">'+issue+'</b>':B('Budget covered','ok'))+a('View payment balances','balance','link')+payNote
 const cta=page.querySelector('.form button.primary');if(cta)cta.disabled=!!issue
 if(valid)remember('draft',draft)
}
document.addEventListener('input',e=>{
 if(e.target.matches('[data-n]')){draft[e.target.dataset.n]=e.target.valueAsNumber;syncBudget()}
 if(e.target.name==='access'){draft.access=e.target.value;syncBudget()}
})
const linkField=(label,target)=>'<div class="copyBlock"><label class="label" for="copyUrl">'+label+'</label><div class="copyLine"><input readonly id="copyUrl" value="'+escapeText(location.href.split('#')[0]+'#'+target)+'"><button class="btn primary" data-copy aria-live="polite">Copy link</button></div><small role="status"></small></div>'
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-copy]');if(!b||document.querySelector('dialog[open]'))return
 const input=document.getElementById('copyUrl')
 try{await navigator.clipboard.writeText(input.value)}catch{input.select();if(!document.execCommand('copy')){b.parentElement.nextElementSibling.textContent='Link selected. Press ⌘C or Ctrl+C to copy.';return}}
 b.textContent='Copied!';setTimeout(()=>b.textContent='Copy link',1900)
})
views.share=()=>dialog(views.report(),'<div class="between"><h2>Share findings</h2>'+a('Close','report','link')+'</div><p>Anyone with the link can see counts and the suggested fix. Names, quotes, screenshots and payment details stay private.</p>'+linkField('Report link','public')+a('Preview public report','public','btn','arrow-up-right')+a('Disable link','report','ghost'))
views.invite=()=>shell('<div class="signal">Study published</div>'+title('Invite your first testers.',published.access==='public'?'Public · Listed in Explore tests.':'Unlisted · Anyone with this link can join. It won’t appear in Explore tests.')+box(studyTile+linkField('Study link','intro')+pair(a('Preview invitation','intro'),go('View study','waiting')))+box('<h3>Ready to share</h3><p>Can you get ready to make your first payment in CKB Keyway? Take five minutes to show us what’s clear and what’s confusing. Stopping is fine. You’ll receive '+format(published.base)+' test CKB for a documented attempt.</p>'+payNote),'studies','mini')
function beforeNavigate(to){
 if(id==='publish'&&to==='invite'){published={...draft};remember('published',published);submitted=false}
 if(to==='sent')submitted=true
 return true
}
const previewEarnings=views.earnings
views.earnings=()=>submitted?previewEarnings().replace(amt('100'),amt(format(100+published.base))).replace(followRow,movement('clock-3','First payment','Attempt · In review',format(published.base)+' CKB','attemptReview')+followRow):previewEarnings()
screens.attemptReview='First payment · In review'
views.attemptReview=()=>moneyPage('In review','First payment · Test attempt',amt(format(published.base))+'<p>The researcher will review your feedback. Your reward will be added to your payment balance once paid.</p>'+go('View earnings','earnings'),'earnings','Earnings')
const sentPreview=views.sent
views.sent=()=>{submitted=true;return sentPreview()}
views.consent=()=>{const need=published.base+(published.limit?published.extra:0)
 if(need>450)return notice('Payment setup','We can’t deliver your reward yet.','This test needs room for '+format(need)+' test CKB. You can currently receive 450. Your place hasn’t been used.',a('Back to tests','browse','btn primary'),'browse','wifi-off')
 return shell(title('Ready to receive rewards','We checked your account before you start.')+box(studyTile+row('Test reward',format(published.base)+' test CKB')+(published.limit?row('Optional follow-up',format(published.extra)+' test CKB'):'')+row('Room to receive','450 test CKB')+B('Ready to receive','ok')+'<p>You don’t need to add funds to take this test. We’ll check again when the researcher pays you.</p>'+payNote+go('Begin attempt','predict')+a('Leave study','browse','ghost')),'browse','mini')}

