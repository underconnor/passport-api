const {test}=require('node:test');
const assert=require('node:assert/strict');
const {surveyResponseSchema,dayTimes,summarize,survey}=require('../dist/survey');
const {statisticsWorkbook}=require('../dist/statistics-export');
const {unzipSync,strFromU8}=require('fflate');
const valid={slots:[0,1,23,24,119],unavailable:false,consentAccepted:true,consentVersion:survey.consentVersion};
test('exact 120 valid slots, unavailable xor slots, strict identity and consent',()=>{
  assert.equal(surveyResponseSchema.safeParse(valid).success,true);
  assert.equal(surveyResponseSchema.safeParse({...valid,slots:Array.from({length:120},(_,i)=>i)}).success,true);
  for(const change of [{slots:[120]},{slots:[-1]},{slots:[0,0]},{slots:[0.5]},{slots:[]},{unavailable:true},{studentId:'fake'},{displayName:'fake'},{membershipStatus:'active'},{consentVersion:'old'},{consentAccepted:false}])assert.equal(surveyResponseSchema.safeParse({...valid,...change}).success,false);
  assert.equal(surveyResponseSchema.safeParse({...valid,slots:[],unavailable:true}).success,true);
});
test('time boundaries, contiguous blocks and summaries',()=>{
  assert.equal(dayTimes(valid.slots,0),'11:00–12:00, 22:30–23:00');
  assert.equal(dayTimes(valid.slots,4),'22:30–23:00');
  assert.equal(dayTimes(valid.slots,2),'');
  const s=summarize([{slots:valid.slots,unavailable:false},{slots:[0],unavailable:false},{slots:[],unavailable:true}]);
  assert.equal(s.total,3);assert.equal(s.available,2);assert.equal(s.unavailable,1);assert.equal(s.counts[0],2);assert.equal(s.counts[119],1);assert.equal(s.counts.length,120);
});
test('XLSX contains survey-specific sheets, full text identifiers, no formulas',async()=>{
  const file=unzipSync(await statisticsWorkbook([['이름','학번'],['=1+1','0012345678']],[['시간','월'],['11:00',1]],true));
  assert.match(strFromU8(file['xl/workbook.xml']),/설문 응답.*시간대 집계/);
  const sheet=strFromU8(file['xl/worksheets/sheet1.xml']);
  assert.match(sheet,/0012345678/);assert.match(sheet,/=1\+1/);assert.doesNotMatch(sheet,/<f>/);
});
